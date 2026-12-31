"""Fixed structural scale, rendered density pixels and reversible amplitude controls."""
import base64
import io
import json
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

    def verify_export(kind,fixed):
        page.click('#inspectResult')
        page.wait_for_selector('#saveKeyed:visible')
        assert page.is_visible('#resultKey')
        if not ev('exportScale'):
            shot('key430-'+str(kind))
        with page.expect_download() as saved:
            page.click('#saveResult')
        display=json.loads(saved.value.path().read_text())['display']
        with page.expect_download() as image:
            page.click('#saveKeyed')
        # Decode the actual download and compare the canvas region exactly.
        png=base64.b64encode(image.value.path().read_bytes()).decode()
        pixels=ev("""async data=>{
          const img=new Image()
          img.src='data:image/png;base64,'+data
          await img.decode()
          if(img.width!==cv.width||img.height!==cv.height+Math.ceil(78*cv.width/W))throw Error('Dimensions')
          const out=document.createElement('canvas')
          out.width=img.width;out.height=img.height
          const ctx=out.getContext('2d')
          ctx.drawImage(img,0,0)
          const a=ctx.getImageData(0,0,cv.width,cv.height).data
          const b=c.getImageData(0,0,cv.width,cv.height).data
          if(!a.every((x,i)=>x===b[i]))throw Error('Viewport changed')
          const ratio=cv.width/W
          return [14,W-132,W-104].map(x=>Array.from(ctx.getImageData(x*ratio,cv.height+35*ratio,1,1).data))
        }""",png)
        if fixed:
            assert display['mode']=='fixed' and display['range']==[0,1]
            assert pixels==[[35,24,69,255],[255,237,112,255],[153,153,164,255]]
            assert display['missingRGB']==pixels[2][:3]
        else:
            assert display['mode']=='amplitude' and display['reversed']
            assert abs(display['gainPercent']-165)<1e-9
            assert display['range']==ev('[-limit,limit]')
            assert display['colors']==ev('ramps[1].slice().reverse()')
            assert pixels[:2]==[list(bytes.fromhex(c[1:]))+[255] for c in display['colors'][::len(display['colors'])-1]]
        ev('closeLab()')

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
        if kind in (17,19):
            verify_export(kind,kind in (17,19))
        page.uncheck('#fixedStructure')
        if kind in (11,18):
            verify_export(kind,kind in (17,19))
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
    # Check a high-DPI redraw before returning to the regular pixel ratio.
    ev('exportScale=2;paint()')
    verify_export(18,True)
    ev('exportScale=0;paint()')
    assert not errors,errors
    print('Both dimensions, endpoint and gap pixels, linked slices and A/B settings passed.')
    browser.close()
