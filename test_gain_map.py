"""Offline RMS gate audit, multi-batch 3D reference and archive round trip."""
import base64
import io
import json
import os
from pathlib import Path
import shutil
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def reference(data,kind,limit):
    # Independent direct NumPy gates in file order. Gaps take priority.
    a=data.astype(float)
    expected=np.full_like(a,np.nan)
    codes=np.zeros_like(a,dtype='u1')
    floor=np.sqrt(np.nanmean(a*a,axis=1))/limit if limit else np.zeros(len(a))
    for z in range(a.shape[1]):
        gate=a[:,max(0,z-3):z+4]
        missing=~np.isfinite(a[:,z])
        low=4*np.isfinite(gate).sum(1)<3*gate.shape[1]
        keep=~(missing|low)
        local=np.sqrt(np.nanmean(gate[keep]**2,axis=1))
        codes[low,z]=3
        codes[missing,z]=4
        codes[keep,z]=np.where(local==0,2,local<floor[keep])
        if kind==16:
            scale=np.maximum(local,floor[keep])
            local=np.divide(a[keep,z],scale,out=np.zeros_like(local),where=scale>0)
        expected[keep,z]=local
    return expected,codes


def read_buffer(expr,dtype):
    encoded=ev("""async()=>{
      const reader=new FileReader()
      const ready=new Promise(resolve=>reader.onload=()=>resolve(reader.result.split(',')[1]))
      reader.readAsDataURL(new Blob(["""+expr+"""]))
      return ready
    }""")
    return np.frombuffer(base64.b64decode(encoded),dtype=dtype)


def save():
    with page.expect_download() as dl:
        page.click('#rmsSave')
    return dl.value.path()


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
    for kind in [16,7]:
        configure(kind,radius=12)
        assert 'QC' in page.inner_text('#batchPlan')
        ev('applyProcess()')
        wait('!processor&&!!processed',timeout=40000)
        page.click('#inspectGates')
        for w,h,theme in [(1440,900,0),(1200,760,8)] if kind==16 else [(1440,900,8),(1200,760,0)]:
            page.set_viewport_size(dict(width=w,height=h))
            ev(f'setTheme({theme})')
            page.select_option('#rmsMode',index=0)
            if kind==16:
                page.click('#rmsLegend button:nth-child(2)')
                assert 'Gain 2×' in page.inner_text('#rmsRead')
            assert ev('rmsDesk.parentNode.scrollWidth<=rmsDesk.parentNode.clientWidth+1')
            assert ev('rmsDesk.parentNode.scrollHeight<=rmsDesk.parentNode.clientHeight+1')
            # Sample a patch away from the crosshair and labels.
            pixels="Array.from(rmsSlice.getContext('2d').getImageData(92,56,8,8).data)"
            status_pixels=ev(pixels)
            shot(f'map-{kind}-{w}')
            page.select_option('#rmsMode',index=1)
            assert 'Gray' in page.inner_text('#rmsScale') and ev(pixels)!=status_pixels
            page.press('#rmsTraces','ArrowRight')
            with np.load(save()) as file:
                assert file['result'].shape==tuple(ev('[Y.length,X.length]'))
            shot(f'values-{kind}-{w}')
        ev('closeLab()')
        print('Pelican Delta',kind,ev('resultMethods.get(backup).parameters.gateQC'),flush=True)

    shape=(41,51,256)
    i,z=np.ogrid[:2091,:256]
    data=(np.cos(.31*z+.08*i)*np.where(z<128,.025,2)+.003*np.sin(.72*z)).astype('f4')
    data[2]=0
    data[9,80:96]=0
    data[12,0]=np.nan
    data[17,88]=np.nan
    data[2047,86:88]=np.nan
    data[2048,88:91]=np.nan
    data[2048,0]=1e12
    data[2090,-3:-1]=np.nan
    buf=io.BytesIO()
    np.save(buf,data.reshape(shape))
    axes=dict(schema='seis3d.axes.v1',shape=shape,inline=[440,-2],crossline=[750,-3],vertical=[-12,4,'ms'])
    page.set_input_files('#file',[
        dict(name='Gates.npy',mimeType='application/octet-stream',buffer=buf.getvalue()),
        dict(name='Gates.npy.json',mimeType='application/json',buffer=json.dumps(axes).encode())])
    wait("D.name==='Gates.npy'&&!D.preview&&volume")
    for kind,limit in [(16,2),(16,0),(7,0)]:
        ev('Z=88')
        configure(kind,limit)
        if kind==7:
            ev('window.prior=backup;applyProcess();pauseProcessing.click()')
            wait("batchState.textContent==='Paused'")
            page.click('#cancelProcessing')
            assert ev('backup===prior&&gateFlags.has(backup)')
            configure(kind)
        ev('applyProcess()')
        wait('!processor&&!!processed')
        expected,codes=reference(data,kind,limit)
        actual=read_buffer('backup','f4').reshape(data.shape)
        np.testing.assert_allclose(actual,expected,atol=1e-7,rtol=1e-6)
        packed=read_buffer('gateFlags.get(backup)','u1')
        unpacked=((packed[:,None]>>[0,2,4,6])&3).ravel()[:data.size].reshape(data.shape)
        np.testing.assert_array_equal(unpacked,np.where(codes==4,0,codes))
        counts=np.bincount(codes.ravel(),minlength=5)
        ev('toggleProcess()')
        page.click('#inspectResult')
        with page.expect_download() as dl:
            page.click('#saveResult')
        params=json.loads(dl.value.path().read_text())['parameters']
        assert params['batch']['batches']==2
        assert params['gateQC']==dict(limited=counts[1],zero=counts[2],lowCoverage=counts[3],missing=counts[4])
        page.click('#reviewGates')
        assert ev('!processed&&Z===88')
        for code,label in [(4,'Missing center'),(3,'Low coverage'),(2,'Zero RMS')]:
            page.click(f'#rmsLegend button:nth-child({code+1})')
            assert label in page.inner_text('#rmsRead')
            if kind==16 and limit and code==3:
                shot('coverage')
        page.press('#rmsSlice','ArrowLeft')
        page.press('#rmsTraces','ArrowRight')
        assert ev('!processed&&Z===88&&rmsZ.value==="89"')
        page.click('#rmsPrev')
        with np.load(save(),allow_pickle=False) as f:
            meta=json.loads(f['seis3d_rms_json'].tobytes())
            assert meta['gateInclusive']==[85,91] and meta['sample']==88
            assert meta['vertical']==dict(origin=-12,step=4,unit='ms')
            assert meta['counts']==np.bincount(codes[:,88],minlength=6).tolist()
            np.testing.assert_array_equal(f['inline'],np.arange(360,441,2))
            np.testing.assert_array_equal(f['crossline'],np.arange(600,751,3))
            np.testing.assert_array_equal(f['source_trace'],np.arange(2091,0,-1).reshape(shape[:2]))
            for key,a in [('result',actual),('original',data),('status',codes)]:
                np.testing.assert_array_equal(f[key],a[::-1,88].reshape(shape[:2]))
        page.click('#rmsSlice',position=dict(x=150,y=90))
        page.click('#rmsNext')
        row=int((90-29)*41/(ev('rmsSlice.clientHeight')-33))
        assert f'IL {360+2*row}' in page.inner_text('#rmsTraceName')
        page.click('#rmsLocate')
        assert ev(f'processed===backup&&trace===at(B,A)&&A==={row}&&Z===89&&!lab.open')
        print(kind,limit,'all samples, flags, QC and NPZ matched',counts,flush=True)
    # Simulate a hole in the bin lookup separately from a missing sample.
    ev('G[1]=-1;rmsPanel()')
    page.click('#rmsLegend button:nth-child(6)')
    assert page.is_disabled('#rmsLocate') and page.is_hidden('#rmsTraces')
    with np.load(save()) as f:
        assert f['status'][0,1]==5 and f['source_trace'][0,1]==0
        assert np.isnan(f['result'][0,1]) and np.isnan(f['original'][0,1])
    assert not errors,errors
    browser.close()
