"""Software WebGPU RMS tile audit, cancellation, sparse SEG-Y and late CPU restart."""
import base64
import json
import os
from pathlib import Path
import shutil
import struct
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def fixture(retry):
    # Two full 1024-trace transfers and a short tile. Both axes descend.
    positions=[(y,x) for y in reversed(range(41)) for x in reversed(range(51))
               if (y,x) not in {(0,0),(40,50),(14,21)}]
    i,z=np.ogrid[:len(positions),:256]
    data=(np.cos(.31*z+.08*i)*np.where(z<128,.025,2)+.003*np.sin(.72*z)).astype('f4')
    data[2]=0
    data[9,80:96]=0
    data[0,0]=np.nan
    data[17,88]=np.nan
    data[1023:1025,86:88]=np.nan
    data[2047,86:88]=np.nan
    data[2048,88:91]=np.nan
    data[2048,0]=1e25 if retry else 1e12
    data[-1,-3:-1]=np.nan
    payload=bytearray(b'C01 SYNTHETIC RMS TEST'.ljust(3200)+bytes(400))
    for pos,value in [(3216,4000),(3220,256),(3224,5),(3228,4),(3500,256),(3502,1)]:
        struct.pack_into('>H',payload,pos,value)
    for (y,x),trace in zip(positions,data):
        header=bytearray(240)
        struct.pack_into('>HH',header,114,256,4000)
        struct.pack_into('>ii',header,188,100+y,500+x)
        payload.extend(header+trace.astype('>f4').tobytes())
    return data,np.array(positions),bytes(payload)


def reference(data):
    # Direct float64 windows. Exclude padding when calculating required coverage.
    a=data.astype(float)
    expected=np.full_like(a,np.nan)
    codes=np.zeros_like(data,dtype='u1')
    for z in range(a.shape[1]):
        gate=a[:,max(0,z-3):z+4]
        missing=~np.isfinite(a[:,z])
        low=4*np.isfinite(gate).sum(1)<3*gate.shape[1]
        keep=~(low|missing)
        expected[keep,z]=np.sqrt(np.nanmean(gate[keep]**2,axis=1))
        codes[expected[:,z]==0,z]=2
        codes[low,z]=3
        codes[missing,z]=4
    return expected,codes


def buffer(expr,dtype):
    encoded=ev("""async()=>{
      const reader=new FileReader()
      const ready=new Promise(resolve=>reader.onload=()=>resolve(reader.result.split(',')[1]))
      reader.readAsDataURL(new Blob(["""+expr+"""]))
      return ready
    }""")
    return np.frombuffer(base64.b64decode(encoded),dtype=dtype)


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.mouse.move(1,1)
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


def configure(radius):
    ev('processPanel(true,7)')
    page.select_option('#computeMode','1')
    page.fill('#windowRadius',str(radius))
    page.fill('#rmsCoverage','75')


def apply():
    ev('applyProcess()')
    wait('!processor&&!!processed',timeout=60000)


def layout(w,h,theme):
    page.set_viewport_size(dict(width=w,height=h))
    ev(f'setTheme({theme})')


with sync_playwright() as p:
    args=['--enable-unsafe-webgpu','--use-angle=swiftshader','--enable-features=Vulkan']
    browser=p.chromium.launch(executable_path=shutil.which('chromium'),args=args)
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
    page.set_default_timeout(18000)
    configure(12)
    assert '171 tiles' in page.inner_text('#gpuPlan')
    page.locator('#gpuPlan').scroll_into_view_if_needed()
    shot('plan')
    ev('applyProcess();pauseProcessing.click()')
    wait("batchState.textContent==='Paused'")
    assert ev('batchProgress.value===455')
    shot('paused')
    page.click('#pauseProcessing')
    wait('!processor&&!!processed',timeout=60000)
    audit=ev('resultMethods.get(backup).parameters.rmsChecks')
    assert audit['tiles']==171 and audit['finite']==2907 and audit['adapter']=='WebGPU software',audit
    print('Delta',audit,flush=True)
    for w,h,t in [(1440,900,0),(1200,760,8)]:
        layout(w,h,t)
        page.click('#inspectResult')
        page.wait_for_selector('#resultStats')
        assert ev('resultReview.parentNode.scrollWidth<=resultReview.parentNode.clientWidth+1')
        assert '171 WebGPU tiles' in page.inner_text('#resultMethod')
        shot('check-'+str(w))
        page.click('#largestCheck')
        assert ev('rmsZ.valueAsNumber')==audit['worst']['sample']
        assert str(audit['worst']['traceIndex']+1) in page.inner_text('#rmsTraceName')
        assert 'Rel. error' in page.inner_text('#rmsRead')
        assert ev('rmsDesk.parentNode.scrollHeight<=rmsDesk.parentNode.clientHeight+1')
        shot('worst-'+str(w))
        ev('closeLab()')
    configure(12)
    ev('window.prior=backup;window.mask=gateFlags.get(backup);applyProcess();pauseProcessing.click()')
    wait("batchState.textContent==='Paused'")
    page.click('#cancelProcessing')
    assert ev('!processor&&processed===prior&&gateFlags.get(backup)===mask')
    ev('delete window.prior;delete window.mask')
    for retry in (False,True):
        data,coords,payload=fixture(retry)
        name='Restart.sgy' if retry else 'Gates.sgy'
        page.set_input_files('#file',dict(name=name,mimeType='application/octet-stream',buffer=payload))
        page.click('#readSegy')
        wait("name=>D.name===name&&!D.preview&&volume",arg=name)
        ev('Z=88')
        configure(3)
        apply()
        expected,codes=reference(data)
        actual=buffer('backup','f4').reshape(data.shape)
        np.testing.assert_allclose(actual,expected,atol=1e-6,rtol=1e-5)
        packed=buffer('gateFlags.get(backup)','u1')
        unpacked=((packed[:,None]>>[0,2,4,6])&3).ravel().reshape(data.shape)
        np.testing.assert_array_equal(unpacked,np.where(codes==4,0,codes))
        counts=np.bincount(codes.ravel(),minlength=5)
        engine='CPU fallback' if retry else 'WebGPU software'
        ev('toggleProcess()')
        layout(*( (1440,900,8) if retry else (1200,760,0) ))
        page.click('#inspectResult')
        with page.expect_download() as dl:
            page.click('#saveResult')
        report=json.loads(dl.value.path().read_text())
        assert report['engine']==engine
        params=report['parameters']
        assert params['batch']['bufferBytes']==2**20 and params['batch']['batches']==3
        assert params['gateQC']==dict(limited=0,zero=counts[2],lowCoverage=counts[3],missing=counts[4])
        checks=params['rmsChecks']
        assert checks['tiles']==(2 if retry else 3)
        assert checks['finite']+checks['blank']==17*checks['tiles'] and checks['blank']>0
        assert checks['maxRelative']<=1e-5 and page.is_visible('#largestCheck')!=retry
        if retry:
            assert 'safe GPU range' in checks['fallback']
            np.testing.assert_array_equal(actual,expected.astype('f4'))
            assert '3 CPU batches' in page.inner_text('#resultMethod')
            shot('restart')
        else:
            w=checks['worst']
            k=w['traceIndex'],w['sample']
            np.testing.assert_allclose(w['reference'],expected[k],rtol=1e-12)
            assert actual[k]==w['value']
        page.click('#reviewGates')
        page.click('#rmsLegend button:nth-child(4)')
        assert 'Low coverage' in page.inner_text('#rmsRead')
        assert engine in page.inner_text('#rmsDesk')
        with page.expect_download() as dl:
            page.click('#rmsSave')
        with np.load(dl.value.path(),allow_pickle=False) as f:
            meta=json.loads(f['seis3d_rms_json'].tobytes())
            assert meta['engine']==engine and meta['rmsChecks']==checks
            assert meta['counts'][5]==3
            y,x=coords.T
            np.testing.assert_array_equal(f['status'][y,x],codes[:,88])
            np.testing.assert_array_equal(f['source_trace'][y,x],np.arange(1,len(data)+1))
            np.testing.assert_array_equal(f['result'][y,x],actual[:,88])
            np.testing.assert_array_equal(f['original'][y,x],data[:,88])
            assert np.isnan(f['result'][0,0]) and f['status'][0,0]==5
        shot('sparse-'+str(retry))
        page.click('#rmsLegend button:nth-child(6)')
        assert page.is_disabled('#rmsLocate')
        ev('closeLab()')
        print(engine,'matched',actual.size,'samples, mask, QC and NPZ',counts,flush=True)
    configure(65)
    assert 'Outside' in page.inner_text('#gpuPlan')
    apply()
    assert ev('resultMethods.get(backup).parameters.rmsChecks.tiles===0&&!!gateFlags.get(backup)')
    assert not errors,errors
    browser.close()
