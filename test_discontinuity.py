"""Check 2D discontinuity against residual energy on lines and independent cube rows."""
import io
import os
from pathlib import Path
import shutil
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=880))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    page.wait_for_function('D.demo')
    ev=page.evaluate
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    page.set_default_timeout(10000)

    y,x,t=np.ogrid[:5,:83,:129]
    delay=6*np.sin(x/12)+y*3+9*(x>33+y)+4*(x>65)
    cube=(np.cos(.42*(t-delay))+.3*np.sin(.9*t-.07*x)).astype('f4')
    cube[:,12,62:65]=np.nan
    cube[:,22,63]=np.nan
    cube[:,45:49,70:90]=0
    # Evaluate the energy orthogonal to the three-trace mean. No running sums.
    ref=np.full(cube.shape,np.nan)
    for row in range(len(cube)):
        for col in range(1,cube.shape[1]-1):
            block=cube[row,col-1:col+2].astype(float)
            valid=np.isfinite(block).all(axis=0)
            residual=((block-block.mean(axis=0))**2).sum(axis=0)
            energy=(block**2).sum(axis=0)
            for z in range(cube.shape[-1]):
                gate=slice(max(0,z-3),z+4)
                mask=valid[gate]
                if mask.mean()<.75 or not np.isfinite(block[1,z]):
                    continue
                total=energy[gate][mask].sum()
                if total:
                    ref[row,col,z]=residual[gate][mask].sum()/total

    for line in [True,False]:
        for order in ['C','F']:
            name=('Line' if line else 'Grid')+order+'.npy'
            buf=io.BytesIO()
            np.save(buf,np.array(cube[2] if line else cube,order=order))
            page.set_input_files('#file',dict(name=name,mimeType='application/octet-stream',buffer=buf.getvalue()))
            page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
            width,height=(1200,760) if line else (1440,880)
            page.set_viewport_size(dict(width=width,height=height))
            ev('setTheme('+('8' if order=='C' else '0')+');switchTab(1)')
            page.click('#analysisLinks button[onclick="processPanel(true,19)"]')
            assert ev("num('attr')===19 && $('binField').hidden && !$('completeField').hidden")
            if line:
                ev('applyProcess()')
                assert 'ordered' in page.inner_text('#warning')
                page.check('#lineOrdered')
                assert not page.inner_text('#warning')
            page.fill('#windowRadius','3')
            page.fill('#minComplete','75')
            page.wait_for_timeout(220)
            shot('editor'+name)
            page.click('button[onclick="applyProcess()"]')
            page.wait_for_function("processed && sampleQuantity()==='2D discontinuity'")
            assert ev("resultMethods.get(processed).unit==='unitless'")
            actual=np.array(ev('Array.from(processed)'),float)
            expected=(ref[2] if line else ref).ravel()
            np.testing.assert_allclose(actual,expected,atol=1e-6,rtol=0)
            print(name,'max absolute error',np.nanmax(abs(actual-expected)))
            page.wait_for_timeout(230)
            shot('result'+name)
    assert not errors,errors
    browser.close()
