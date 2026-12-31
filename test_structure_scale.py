"""Fixed structural scale, rendered density pixels and reversible amplitude controls."""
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
    y,x,t=np.ogrid[:19,:91,:145]
    phase=t*.42+1.35*np.sin(x/8+y/5)+2.6*(x>42+y//3)
    cube=(np.cos(phase)+.5*np.sin(1.6*phase)).astype('f4')
    cube[:,10:16,:]=1
    cube[:,20:23,60:73]=np.nan
    cube[:,30:33,:]=np.array([1,-1,0])[:,None]
    buf=io.BytesIO()
    np.save(buf,cube)
    page.set_input_files('#file',dict(name='Fold.npy',mimeType='application/octet-stream',buffer=buf.getvalue()))
    page.wait_for_function("D.name==='Fold.npy'&&volume&&!D.preview")
    ev("A=9;B=45;Z=66;switchTab(1);setStyle(0);$('gain').value=165;$('flip').checked=true;setPalette(1)")
    original=ev('[clip,limit]')
    for kind in [17,19,11,18]:
        light=kind in (11,19)
        width,height=(1440,880) if kind in (17,11) else (1200,760)
        page.set_viewport_size(dict(width=width,height=height))
        ev(f"setTheme({8 if light else 0});switchTab(1);processPanel(true,{kind})")
        page.fill('#windowRadius','3')
        page.click('button[onclick="applyProcess()"]')
        page.wait_for_function("k=>!processor && processed && sampleQuantity()===attributeNames[k]",arg=kind)
        assert page.is_visible('#structureKey') and not page.is_visible('#amplitudeTools')
        assert page.inner_text('#structureName').lower()==ev('sampleQuantity()').lower()
        if kind in (17,19):
            pixels=ev("""[12,31,21].map(x=>Array.from(c.getImageData(
                Math.floor(87+(x+.5)*(W-144)/91),Math.floor(67.5+66.5*(L-135)/145),1,1).data))""")
            ends=[[35,24,69,255],[255,237,112,255]]
            assert pixels==(ends[::-1] if kind==17 else ends)+[[153,153,164,255]],pixels
        if kind in (11,18):
            ev("$('mode').selectedIndex=0;switchTab(0)")
            assert page.is_visible('#structureKey')
            ev("$('mode').selectedIndex=2;switchTab(0)")
            assert page.is_visible('#structureKey')
        page.wait_for_timeout(200)
        shot('scale428-'+str(kind))
        page.uncheck('#fixedStructure')
        assert page.is_visible('#amplitudeTools')
        page.check('#fixedStructure')
        ev('toggleProcess()')
        assert ev("[clip,limit]")==original
        assert ev("$('flip').checked && $('gain').value==='165' && $('palette').selectedIndex===1")
        assert not page.is_visible('#structureChoice')
        ev('toggleProcess()')
        assert page.is_visible('#structureKey')
        ev('switchTab(1);setStyle(1)')
        assert not page.is_visible('#structureChoice')
        ev('setStyle(0)')
    assert not errors,errors
    print('Both dimensions, endpoint and gap pixels, linked slices and A/B settings passed.')
    browser.close()
