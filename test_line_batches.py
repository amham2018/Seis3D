"""Offline line preview, trace-batch boundaries and original record order."""
import base64
import io
import json
import os
from pathlib import Path
import shutil
import struct
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def synthetic(rows,width):
    y,x,z=np.ogrid[:rows,:width,:256]
    a=(np.cos(.32*z+.03*x+.75*y+1.7*(x%37>19))+.23*np.sin(.88*z+.2*x)).astype('f4')
    a[:,50:54,20:35]=0
    a[:,101,127:129]=np.nan
    for edge in range(2046,rows*width,2046):
        a.reshape(-1,256)[edge-1,70:72]=np.nan
        a.reshape(-1,256)[edge,160]=np.nan
    return a


def reference(cube,kind):
    # Residual energy about the three-trace mean, summed directly in each gate.
    left,center,right=(cube[:,k:k+cube.shape[1]-2].astype(float) for k in range(3))
    mean=(left+center+right)/3
    valid=np.isfinite(mean)

    def gates(a):
        padded=np.pad(a,((0,0),(0,0),(3,3)))
        return np.lib.stride_tricks.sliding_window_view(padded,7,axis=2).sum(axis=-1)

    residual=gates(np.where(valid,sum((v-mean)**2 for v in (left,center,right)),0))
    energy=gates(np.where(valid,sum(v*v for v in (left,center,right)),0))
    enough=gates(valid)*4>=3*gates(np.ones_like(valid))
    result=np.full(cube.shape,np.nan)
    np.divide(residual,energy,out=result[:,1:-1],where=enough&(energy>0)&np.isfinite(center))
    return result if kind==19 else 1-result


def segy(cube,coords):
    data=bytearray(b'C01 SYNTHETIC LINE TEST'.ljust(3200)+bytes(400))
    for pos,v in [(3216,4000),(3220,256),(3224,5),(3228,4),(3500,256),(3502,1)]:
        struct.pack_into('>H',data,pos,v)
    for y,x in coords:
        header=bytearray(240)
        struct.pack_into('>HH',header,114,256,4000)
        struct.pack_into('>ii',header,188,100+y,500+x)
        data.extend(header+cube[y,x].astype('>f4').tobytes())
    return bytes(data)


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.mouse.move(1,1)
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


def settings(kind):
    ev(f'processPanel(true,{kind})')
    page.fill('#windowRadius','3')
    page.fill('#minComplete','75')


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
    for w,h,theme,kind in [(1440,900,0,19),(1200,760,8,17),(1440,900,8,17),(1200,760,0,19)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme})')
        settings(kind)
        assert '86 batches' in page.inner_text('#batchPlan')
        assert ('0.001638' if kind==19 else '0.998362') in page.inner_text('#lineCaption')
        page.press('#linePlot','ArrowRight')
        assert ev("Z===130&&lineSample.value==='131'")
        page.press('#linePlot','Home')
        assert 'Gate 0–3' in page.inner_text('#lineCaption')
        page.fill('#lineSample','130')
        assert ev('methodEditor.scrollWidth<=methodEditor.clientWidth+1')
        shot(f'preview-{w}-{theme}')
        ev('applyProcess()')
        wait("batchProgress.value>=908*5")
        page.click('#pauseProcessing')
        wait("batchState.textContent==='Paused'")
        done=ev('batchProgress.value')
        assert done%908==0 and 'bins' in page.inner_text('#batchCount')
        assert ev("document.querySelector('footer').scrollWidth<=innerWidth+1")
        shot(f'paused-{w}-{theme}')
        page.click('#cancelProcessing')
        assert ev('!processor&&!processed&&batchMonitor.hidden')

    for grid in (False,True):
        if grid:
            cube=synthetic(19,243)
            holes={(0,0),(2,150),(16,203),(17,0)}
            for coord in holes:
                cube[coord]=np.nan
            coords=[(y,x) for y in reversed(range(19)) for x in reversed(range(243)) if (y,x) not in holes]
            payload=segy(cube,coords)
            name='Reverse.sgy'
        else:
            cube=synthetic(1,2047)
            coords=[(0,x) for x in range(2047)]
            buf=io.BytesIO()
            np.save(buf,cube[0])
            payload=buf.getvalue()
            name='Ordered.npy'
        page.set_input_files('#file',dict(name=name,mimeType='application/octet-stream',buffer=payload))
        if grid:
            page.click('#readSegy')
        wait('name=>D.name===name&&!D.preview',arg=name)
        assert ev('volume')==grid
        if grid:
            ev('A=2;B=151;Z=130')
            settings(17)
            assert 'Blank result' in page.inner_text('#lineCaption')
            ev('closeLab();A=8;B=102;Z=130')
        else:
            ev('trace=102;Z=130')
        for kind in [17,19]:
            settings(kind)
            if not grid:
                assert 'ordered' in page.inner_text('#lineCaption')
                page.check('#lineOrdered')
            page.fill('#lineSample','128')
            assert 'Blank (coverage)' in page.inner_text('#lineCaption')
            page.fill('#lineSample','150')
            preview=float(page.inner_text('#lineCaption').split(' · Result ')[-1])
            if kind==19:
                ev('window.previousLayer=processed;applyProcess();pauseProcessing.click()')
                wait("batchState.textContent==='Paused'")
                page.click('#cancelProcessing')
                assert ev('processed===previousLayer&&backup===previousLayer&&!processor')
                settings(kind)
                if not grid:
                    page.check('#lineOrdered')
            ev('applyProcess();pauseProcessing.click()')
            wait("batchState.textContent==='Paused'")
            assert ev('batchProgress.value')==2046
            page.click('#pauseProcessing')
            wait('!processor&&!!processed')
            encoded=ev("""async()=>{
              const reader=new FileReader()
              const ready=new Promise(resolve=>reader.onload=()=>resolve(reader.result.split(',')[1]))
              reader.readAsDataURL(new Blob([processed]))
              return ready
            }""")
            result=np.frombuffer(base64.b64decode(encoded),dtype='f4').reshape(-1,256)
            expected=reference(cube,kind)[tuple(np.array(coords).T)]
            np.testing.assert_array_equal(np.isnan(result),np.isnan(expected))
            np.testing.assert_allclose(result,expected,atol=1e-6,rtol=0)
            assert abs(preview-result[coords.index((8 if grid else 0,102)),150])<1e-6
            page.click('#inspectResult')
            with page.expect_download() as saved:
                page.click('#saveResult')
            info=json.loads(saved.value.path().read_text())['parameters']['batch']
            assert info['bufferBytes']==2**21 and info['positions']==cube.shape[0]*cube.shape[1]
            assert info['neighborsPerSide']==1 and info['resultBytes']==result.nbytes
            ev('closeLab()')
            print(name,kind,'max error',np.nanmax(abs(result-expected)))
    assert not errors,errors
    browser.close()
