"""Compare 3D tile edges, hole masks and previews to direct residual energy."""
import base64
import json
import os
from pathlib import Path
import shutil
import struct
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def fixture():
    y,x,z=np.ogrid[:49,:50,:256]
    cube=(np.sin(.21*z+.12*y-.11*x+1.5*(x>42))+.32*np.cos(.3*z+.25*x)).astype('f4')
    holes={(0,0),(42,43),(43,42),(48,49)}
    cube[43,43,80:82]=np.nan
    cube[42,42,144]=np.nan
    cube[4:7,4:7,10:32]=0
    # Reverse file order. The last four tiles meet between indices 42 and 43.
    coords=[(i,j) for i in reversed(range(49)) for j in reversed(range(50)) if (i,j) not in holes]
    payload=bytearray(b'C01 SYNTHETIC TILE TEST'.ljust(3200)+bytes(400))
    for pos,value in [(3216,4000),(3220,256),(3224,5),(3228,4),(3500,256),(3502,1)]:
        struct.pack_into('>H',payload,pos,value)
    for i,j in coords:
        h=bytearray(240)
        struct.pack_into('>HH',h,114,256,4000)
        struct.pack_into('>ii',h,188,100+i,500+j)
        payload.extend(h+cube[i,j].astype('>f4').tobytes())
    return cube,coords,bytes(payload)


def reference(cube,coords,minimum):
    present=set(coords)
    result=np.full((len(coords),256),np.nan)
    def gates(a):
        return np.convolve(a,np.ones(7),'same')
    width=gates(np.ones(256))
    for i,(y,x) in enumerate(coords):
        block=np.array([cube[r,c] for r in range(y-1,y+2) for c in range(x-1,x+2)
                        if (r,c) in present],dtype=float)
        if len(block)<minimum:
            continue
        good=np.isfinite(block).all(0)
        residual=((block-block.mean(0))**2).sum(0)
        energy=gates(np.where(good,(block**2).sum(0),0))
        valid=np.isfinite(cube[y,x])&(energy>0)&(4*gates(good)>=3*width)
        np.divide(gates(np.where(good,residual,0)),energy,out=result[i],where=valid)
    return result


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.mouse.move(1,1)
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


def settings(kind,minimum):
    ev(f'processPanel(true,{kind})')
    page.fill('#windowRadius','3')
    page.fill('#minComplete','75')
    page.fill('#minBins',str(minimum))


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=900))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev,wait=page.evaluate,page.wait_for_function
    url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/'
    page.goto(url.split('#')[0]+'#delta')
    wait('D.delta&&!D.preview')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.delta&&!D.preview')
    page.set_default_timeout(12000)
    assert ev('volumeBatchPlan({n:60000,count:9},G.subarray(0,9),3).bufferBytes')==9*60000*4
    for w,h,theme,kind in [(1440,900,0,18),(1200,760,8,11),(1440,900,8,18),(1200,760,0,11)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme})')
        settings(kind,7)
        assert '108 tiles' in page.inner_text('#batchPlan')
        assert ('0.005014' if kind==18 else '0.994986') in page.inner_text('#volumeCaption')
        assert page.locator('#volumeWaves svg').count()==9
        assert page.inner_text('#volumeExtent')=='440–600 ms'
        page.fill('#volumeSample','0')
        assert 'Gate 0–3' in page.inner_text('#volumeCaption') and ev('Z===130')
        page.fill('#volumeSample','130')
        assert ev('methodEditor.scrollWidth<=methodEditor.clientWidth+1')
        shot(f'preview-{w}-{theme}')
        ev('applyProcess()')
        wait('batchProgress.value>=784*4')
        page.click('#pauseProcessing')
        wait("batchState.textContent==='Paused'")
        assert 'bins' in page.inner_text('#batchCount')
        assert ev("document.querySelector('footer').scrollWidth<=innerWidth+1")
        shot(f'paused-{w}-{theme}')
        page.click('#cancelProcessing')
        assert ev('!processor&&!processed&&batchMonitor.hidden')

    cube,coords,payload=fixture()
    page.set_input_files('#file',dict(name='Tiles.sgy',mimeType='application/octet-stream',buffer=payload))
    page.click('#readSegy')
    wait("D.name==='Tiles.sgy'&&!D.preview&&volume")
    ev('A=42;B=42;Z=80')
    settings(11,7)
    assert 'Low coverage' in page.inner_text('#volumeCaption')
    page.fill('#volumeSample','144')
    assert 'Missing center' in page.inner_text('#volumeCaption')
    page.fill('#volumeSample','150')
    page.fill('#minBins','8')
    assert 'Below minimum' in page.inner_text('#volumeCaption')
    ev('closeLab()')
    for kind,minimum in [(11,7),(18,9)]:
        y,x=(42,42) if kind==11 else (44,44)
        ev(f'A={y};B={x};Z=150')
        settings(kind,minimum)
        predicted=float(page.inner_text('#volumeCaption').split('Result ')[-1])
        if kind==18:
            ev('window.previous=processed;applyProcess();pauseProcessing.click()')
            wait("batchState.textContent==='Paused'")
            page.click('#cancelProcessing')
            assert ev('processed===previous&&backup===previous&&!processor')
            settings(kind,minimum)
        ev('applyProcess();pauseProcessing.click()')
        wait("batchState.textContent==='Paused'")
        assert ev('batchProgress.value')==43*43
        page.click('#pauseProcessing')
        wait('!processor&&!!processed')
        assert ev('clip===percentClip(processed,99)')
        encoded=ev("""async()=>{
          const reader=new FileReader()
          const ready=new Promise(resolve=>reader.onload=()=>resolve(reader.result.split(',')[1]))
          reader.readAsDataURL(new Blob([processed]))
          return ready
        }""")
        result=np.frombuffer(base64.b64decode(encoded),dtype='f4').reshape(-1,256)
        expected=reference(cube,coords,minimum)
        if kind==11:
            expected=1-expected
        np.testing.assert_array_equal(np.isnan(result),np.isnan(expected))
        np.testing.assert_allclose(result,expected,atol=1e-6,rtol=0)
        assert abs(predicted-result[coords.index((y,x)),150])<1e-6
        page.click('#inspectResult')
        with page.expect_download() as download:
            page.click('#saveResult')
        info=json.loads(download.value.path().read_text())['parameters']['batch']
        assert info['bufferBytes']==45*45*256*4 and info['resultBytes']==result.nbytes
        assert info['positions']==2450 and info['batches']==4 and info['neighborsPerSide']==1
        ev('closeLab()')
        print(kind,'max error',np.nanmax(abs(result-expected)))
    assert not errors,errors
    browser.close()
