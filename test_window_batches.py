"""Window attributes on whole traces, including a one-trace tail and gain limits."""
import base64
import io
import json
import os
from pathlib import Path
import shutil
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def fixture():
    i,z=np.ogrid[:2049,:256]
    samples=(np.cos(.31*z+.08*i)*np.where(z<128,.025,2)+.003*np.sin(.72*z)).astype('f4')
    samples[9]=0
    samples[14,40:70]=0
    samples[110,10:40]=np.nan
    samples[2047,23:25]=np.nan
    samples[2048,87:90]=np.nan
    samples[2048,0]=1e12
    return samples


def reference(data,kind,limit):
    # Direct slices, no running sums. Exclude padding from the coverage test.
    data=data.astype(float)
    expected=np.full_like(data,np.nan)
    limited=np.zeros_like(data,dtype=bool)
    zero=0
    floor=np.sqrt(np.nanmean(data**2,axis=1))/limit if limit else 0
    for z in range(data.shape[1]):
        gate=data[:,max(0,z-3):z+4]
        valid=np.isfinite(data[:,z])
        if kind in (7,16):
            valid&=4*np.isfinite(gate).sum(1)>=3*gate.shape[1]
        a=gate[valid]
        if kind==8:
            v=np.nanmean(abs(a),axis=1)
        elif kind==9:
            v=np.nansum(a*a,axis=1)
        elif kind==10:
            v=np.nanstd(a,axis=1)
        else:
            v=np.sqrt(np.nanmean(a*a,axis=1))
            if kind==16:
                if limit:
                    limited[valid,z]=(v>0)&(v<floor[valid])
                zero+=np.count_nonzero(v==0)
                scale=np.maximum(v,floor[valid]) if limit else v
                v=np.divide(data[valid,z],scale,out=np.zeros_like(v),where=scale>0)
        expected[valid,z]=v
    return expected,dict(limitedSamples=int(limited.sum()),limitedTraces=int(limited.any(1).sum()),
                         zeroRmsSamples=int(zero))


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.mouse.move(1,1)
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


def configure(kind,limit=2,radius=3):
    ev(f'processPanel(true,{kind})')
    page.fill('#windowRadius',str(radius))
    if kind in (7,16):
        page.fill('#rmsCoverage','75')
    if kind==16:
        page.fill('#gainLimit',str(limit))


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
    for w,h,theme,kind in [(1440,900,0,16),(1200,760,8,16),(1440,900,8,7),(1200,760,0,10)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme})')
        configure(kind,radius=12)
        assert '86 batches' in page.inner_text('#batchPlan')
        if kind==7:
            page.select_option('#computeMode','1')
            assert not page.is_visible('#batchPlan') and 'CPU preview' in page.inner_text('#gainCaption')
            page.select_option('#computeMode','0')
        page.press('#gainPlot','ArrowRight')
        assert ev("Z===130&&gainSample.value==='131'")
        page.fill('#gainSample','130')
        if kind==16:
            assert 'AGC -2.6292' in page.inner_text('#gainCaption')
        if w==1200:
            page.select_option('#gainZoom','129')
        for el in ['#gainHead','#methodEditor']:
            assert page.locator(el).evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        shot(f'preview-{w}-{theme}')
        ev('applyProcess()')
        wait('batchProgress.value>=910*4')
        page.click('#pauseProcessing')
        wait("batchState.textContent==='Paused'")
        assert ev('batchProgress.value%910===0&&batchLabel.textContent===attributeNames['+str(kind)+']')
        assert ev("document.querySelector('footer').scrollWidth<=innerWidth+1")
        shot(f'paused-{w}-{theme}')
        page.click('#cancelProcessing')
        assert ev('!processed&&!processor&&batchMonitor.hidden')

    data=fixture()
    buf=io.BytesIO()
    np.save(buf,data)
    page.set_input_files('#file',dict(name='Window.npy',mimeType='application/octet-stream',buffer=buf.getvalue()))
    wait("D.name==='Window.npy'&&!D.preview")
    ev('trace=2048;Z=91')
    for kind,limit in [(16,2),(16,0),(7,0),(8,0),(9,0),(10,0)]:
        configure(kind,limit)
        if kind==16:
            page.fill('#gainSample','90')
            assert 'Low coverage' in page.inner_text('#gainCaption')
            page.fill('#gainSample','88')
            assert 'Missing center' in page.inner_text('#gainCaption')
        page.fill('#gainSample','101')
        prediction=float(page.inner_text('#gainCaption').splitlines()[0].split()[-1])
        if kind==7:
            ev('window.prior=processed;applyProcess();pauseProcessing.click()')
            wait("batchState.textContent==='Paused'")
            page.click('#cancelProcessing')
            assert ev('processed===prior&&backup===prior&&!processor')
            configure(kind,limit)
        ev('applyProcess();pauseProcessing.click()')
        wait("batchState.textContent==='Paused'")
        assert ev('batchProgress.value')==2048
        page.click('#pauseProcessing')
        wait('!processor&&!!processed')
        encoded=ev("""async()=>{
          const reader=new FileReader()
          const ready=new Promise(resolve=>reader.onload=()=>resolve(reader.result.split(',')[1]))
          reader.readAsDataURL(new Blob([processed]))
          return ready
        }""")
        actual=np.frombuffer(base64.b64decode(encoded),dtype='f4').reshape(data.shape)
        expected,counts=reference(data,kind,limit)
        np.testing.assert_array_equal(np.isnan(actual),np.isnan(expected))
        np.testing.assert_allclose(actual,expected,atol=1e-7,rtol=1e-6)
        np.testing.assert_allclose(prediction,expected[2048,101],atol=1e-20,rtol=6e-6)
        assert ev('clip===percentClip(processed,99)')
        page.click('#inspectResult')
        with page.expect_download() as download:
            page.click('#saveResult')
        report=json.loads(download.value.path().read_text())
        params=report['parameters']
        assert report['engine']=='CPU' and params['batch']['bufferBytes']==2**21
        assert params['batch']['resultBytes']==actual.nbytes
        if kind==16:
            assert params['gainQC']==counts and page.is_visible('#gainCounts')
            assert bool(counts['limitedSamples'])==bool(limit) and counts['zeroRmsSamples']>0
        if kind==7:
            assert params['requestedEngine']=='CPU'
        ev('closeLab()')
        print(kind,limit,'all samples matched',flush=True)
    assert not errors,errors
    browser.close()
