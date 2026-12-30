"""Offline NPY inline group boundaries against full-survey NumPy neighborhoods."""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright


def reference(cube,row):
    result=np.full(cube.shape[1:],np.nan)
    if row in (0,len(cube)-1):
        return result
    stripe=cube[row-1:row+2].astype(float)
    windows=np.lib.stride_tricks.sliding_window_view(stripe,3,axis=1)
    good=np.isfinite(windows).all(axis=(0,3))
    num=np.where(good,windows.sum(axis=(0,3))**2,0)
    den=np.where(good,9*(windows**2).sum(axis=(0,3)),0)
    for z in range(cube.shape[-1]):
        gate=slice(max(z-2,0),z+3)
        power=den[:,gate].sum(1)
        np.divide(num[:,gate].sum(1),power,out=result[1:-1,z],
                  where=(power>0)&np.isfinite(stripe[1,1:-1,z]))
    return result


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    file=Path(folder)/'Shelf.npy'
    side=file.with_suffix('.npy.json')
    shape=(1200,501,12)
    y,x,z=np.ogrid[:1200,:501,:12]
    cube=(np.sin(z*.7+x*.15+y*.03)+.7*np.cos(x*.02+y*.32+z*.5)).astype('>f4')
    cube[399,200,3:7]=np.nan
    cube[800,350,2:9]=np.nan
    np.save(file,cube)
    side.write_text(json.dumps(dict(schema='seis3d.axes.v1',shape=shape,
        inline=[4000,-2],crossline=[2000,-3],vertical=[150,2.5,'m'])))
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=880))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev,wait=page.evaluate,page.wait_for_function
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo')
    page.set_input_files('#file',[file,side])
    wait("D.name==='Shelf.npy'&&!D.preview&&isWindow()")

    def capture(i):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.wait_for_timeout(300)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'margin417{i}.png')

    def process(enabled=True,shot=False):
        ev('processPanel(true)')
        page.select_option('#attr','11')
        page.fill('#windowRadius','2')
        page.fill('#minBins','9')
        assert page.is_checked('#useMargins')
        if not enabled:
            page.uncheck('#useMargins')
        if shot:
            capture(0)
        ev('applyProcess()')
        wait('!processor')
        assert ev("!!processed&&processed.length===D.values.length&&semblanceResults.has(processed)"),page.inner_text('#note')
        assert ev('!!semblanceResults.get(processed).margin')==enabled

    page.click('#inlineWindow')
    for first in (0,400,800):
        if first:
            page.click('#status button:text("Next")')
        wait('k=>volume&&!D.preview&&D.offset===k',arg=first*501)
        assert ev('D.count===400*501')
        if first==400:
            ev('A=399;B=300;Z=5;switchTab(0)')
            process(False)
            assert ev('Number.isNaN(amp(at(B,A),Z))')
            assert '6 / 9' in page.inner_text('#linkedReadout')
        process(shot=first==400)
        for row in [first,first+1,first+399]:
            values=ev('r=>Array.from(processed.slice(r*501*12,(r+1)*501*12))',row-first)
            np.testing.assert_allclose(np.array(values,dtype=float).reshape(501,12),
                                       reference(cube,row),rtol=1e-6,atol=1e-7)
        if first==400:
            ev('setTheme(8);paint()')
            text=page.inner_text('#linkedReadout')
            assert '9 / 9' in text and '1 / 5' in text and 'Outside group' in text,text
            assert ev('[Y[A],X[B],sourceId(trace)]')==[3200,1400,400*501+201]
            capture(1)
        print('Verified source rows',first,first+399,flush=True)
    assert ev("""async()=>{
      const n=2049,width=2048,stride=n*4,total=width*4
      const plan={rows:[0],start:0,offset:width,stride,total,fmt:'f4',little:true,
        bytes:width*stride,source:{size:total*stride}}
      try{await readMargins(plan,width,n,2*width)}
      catch(e){return e.message.includes('layout or size')}
      return false
    }""")
    # Ascending file order and little-endian signed samples.
    assert ev("""async()=>{
      const source=new Blob([new Int16Array([-5,2,3,4,5,6,7,8])])
      const plan={source,start:0,offset:2,total:8,stride:2,fmt:'i2',little:true,
                  rows:[0,6],bytes:16,descending:false}
      const margin=await readMargins(plan,2,1,4)
      return [margin.low,margin.high,...margin.samples]
    }""")==[4,6,-5,2,7,8]
    assert not errors,errors
    browser.close()
