"""Check spectral gates, complete CPU batches and the last partial batch offline."""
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
    tone=np.cos(2*np.pi*5*z/32+.43+i*.19)
    data=(1.75*tone+.2*np.cos(.36*z+.001*i)).astype('f4')
    data[9]=0
    data[14]=1+.001*tone[14]
    data[2047,23:25]=np.nan
    data[2048,87:90]=np.nan
    return data


def reference(data,phase):
    # Direct centered complex projections with explicit two-sided normalization.
    w=np.hanning(33)
    w*=2/w.sum()
    kernel=w*np.exp(-2j*np.pi*5*np.arange(-16,17)/32)
    expected=np.full(data.shape,np.nan)
    counts=dict(edges=32*len(data),gaps=0,weak=0,overflow=0)
    for start in range(0,len(data),64):
        frames=np.lib.stride_tricks.sliding_window_view(data[start:start+64].astype(float),33,axis=-1)
        coeff=np.einsum('...i,i->...',frames,kernel)
        counts['gaps']+=int(np.isnan(coeff).sum())
        values=np.abs(coeff)
        if phase:
            weak=values<=.001*np.einsum('...i,i->...',abs(frames),w)
            counts['weak']+=int(weak.sum())
            values=np.where(weak,np.nan,np.angle(coeff,deg=True))
        expected[start:start+64,16:-16]=values
    return expected,counts


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.mouse.move(1,1)
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


def configure(kind,delta=False):
    ev(f'processPanel(true,{kind})')
    if delta:
        assert page.input_value('#spectralRadius')=='17'
        page.fill('#spectralRadius','25')
        assert 'Over processing limit' in page.inner_text('#spectralInfo')
    page.fill('#spectralRadius','16')
    page.fill('#spectralTarget','38')
    assert page.input_value('#spectralBin')=='5'
    assert '39.063 Hz applied' in page.inner_text('#spectralInfo')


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
    for w,h,theme,kind in [(1440,900,0,13),(1200,760,8,12),(1440,900,8,13),(1200,760,0,12)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme})')
        configure(kind,True)
        assert '86 batches' in page.inner_text('#batchPlan')
        page.press('#spectralGate','ArrowRight')
        assert ev("Z===130&&spectralSample.value==='131'")
        page.press('#spectralGate','Home')
        assert 'Blank at trace edge' in page.inner_text('#spectralReadout')
        page.click('#spectralReset')
        assert '-143.77°' in page.inner_text('#spectralReadout')
        assert page.locator('#methodEditor').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        shot(f'preview-{w}-{theme}')
        ev('applyProcess()')
        wait('batchProgress.value>=910*4')
        page.click('#pauseProcessing')
        wait("batchState.textContent==='Paused'")
        assert ev(f'batchProgress.value%910===0&&batchLabel.textContent===attributeNames[{kind}]')
        assert ev("document.querySelector('footer').scrollWidth<=innerWidth+1")
        shot(f'paused-{w}-{theme}')
        page.click('#cancelProcessing')
        assert ev('!processed&&!processor&&batchMonitor.hidden')

    data=fixture()
    buf=io.BytesIO()
    shape=(3,683,256)
    np.save(buf,data.reshape(shape))
    axes=dict(schema='seis3d.axes.v1',shape=shape,inline=[42,1],crossline=[20,1],vertical=[-12,4,'ms'])
    page.set_input_files('#file',[
        dict(name='Gate.npy',mimeType='application/octet-stream',buffer=buf.getvalue()),
        dict(name='Gate.npy.json',mimeType='application/json',buffer=json.dumps(axes).encode())])
    wait("D.name==='Gate.npy'&&!D.preview&&volume")
    ev('A=2;B=682;Z=91;switchTab(0)')
    for kind in (12,13):
        configure(kind)
        page.fill('#spectralSample','105')
        assert 'missing samples' in page.inner_text('#spectralReadout')
        page.fill('#spectralSample','106')
        caption=page.inner_text('#spectralReadout')
        assert '412 ms' in caption,caption
        if kind==13:
            ev('window.prior=processed;applyProcess();pauseProcessing.click()')
            wait("batchState.textContent==='Paused'")
            page.click('#cancelProcessing')
            assert ev('processed===prior&&backup===prior&&!processor')
            configure(kind)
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
        expected,counts=reference(data,kind==13)
        np.testing.assert_array_equal(np.isnan(actual),np.isnan(expected))
        if kind==13:
            assert np.nanmax(abs((actual-expected+180)%360-180))<.001
            assert abs(float(caption.split('Phase ')[1][:-1])-expected[-1,106])<.006
            assert ev('attributeScale()===phaseScale&&clip===180&&fixedStructure.checked')
        else:
            np.testing.assert_allclose(actual,expected,atol=1e-6)
            assert abs(float(caption.split('Amplitude ')[1].split()[0])-expected[-1,106])<6e-6
        page.click('#inspectResult')
        with page.expect_download() as download:
            page.click('#saveResult')
        report=json.loads(download.value.path().read_text())
        params=report['parameters']
        assert report['engine']=='CPU' and params['batch']['bufferBytes']==2**21
        assert params['spectralQC']==counts and page.is_visible('#spectralCounts')
        assert (params['requestedHz'],params['hz'],params['binSpacingHz'])==(38,39.0625,7.8125)
        assert (params['samples'],params['intervalMs'],params['spanMs'])==(33,4,128)
        if kind==13:
            assert 'gate center' in params['phaseConvention'] and '0.001' in params['minimumMagnitude']
            with page.expect_download() as saved:
                page.click('#saveKeyed')
            assert saved.value.suggested_filename=='Seis3D-spectral-phase.png'
            assert saved.value.path().read_bytes().startswith(b'\x89PNG')
        ev('closeLab()')
        print(kind,'all samples matched',counts,flush=True)
    assert not errors,errors
    browser.close()
