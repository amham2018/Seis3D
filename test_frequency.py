"""Offline target frequency, cursor spectrum and centered amplitude and phase."""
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
    for w,h,theme in [(1440,880,0),(1200,760,8),(1440,880,8),(1200,760,0)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme});processPanel(true,12)')
        page.fill('#spectralTarget','125')
        assert 'Nyquist' in page.inner_text('#spectralInfo')
        page.fill('#spectralTarget','32.5')
        assert page.input_value('#spectralBin')=='7'
        page.fill('#spectralRadius','50')
        assert page.input_value('#spectralBin')=='13'
        page.fill('#spectralRadius','25')
        page.fill('#spectralTarget','32')
        assert '30.000 Hz applied' in page.inner_text('#spectralInfo')
        assert ev("()=>{const b=document.querySelector('.windowBody');return b.scrollWidth<=b.clientWidth+1}")
        shot(f'frequency425-{w}-{theme}')
        page.click('button[data-method="13"]')
        page.focus('#localSpectrum')
        page.keyboard.press('ArrowLeft')
        assert page.input_value('#spectralTarget')=='25'
        assert '25.000 Hz' in page.inner_text('#spectralInfo')
        shot(f'phase425-{w}-{theme}')
        page.keyboard.press('End')
        assert page.input_value('#spectralBin')=='24'
        box=page.locator('#localSpectrum').bounding_box()
        page.click('#localSpectrum',position=dict(x=box['width']*.5,y=38))
        assert page.input_value('#spectralBin')=='12'
        ev('closeLab()')

    for shape in [(4,320),(2,3,320)]:
        t=np.arange(320)
        data=np.broadcast_to(1.75*np.cos(2*np.pi*6*t/50+.43),shape).astype('f4',order='C')
        data.reshape(-1,320)[-1,267]=np.nan
        buf=io.BytesIO()
        np.save(buf,data)
        name='tone'+str(len(shape))+'.npy'
        axes=dict(schema='seis3d.axes.v1',shape=shape,inline=[42,1],crossline=[20,1],vertical=[0,4,'ms'])
        page.set_input_files('#file',[
            dict(name=name,mimeType='application/octet-stream',buffer=buf.getvalue()),
            dict(name=name+'.json',mimeType='application/json',buffer=json.dumps(axes).encode())])
        page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
        assert ev('volume')==(len(shape)==3)
        for kind in [12,13]:
            ev(f'processPanel(true,{kind})')
            page.fill('#spectralTarget','31')
            assert 'Amplitude 1.75' in page.inner_text('#spectralReadout')
            page.click('button[onclick="applyProcess()"]')
            page.wait_for_function('!!processed')
            actual=np.array(ev('Array.from(processed)'),float).reshape(shape)
            frames=np.lib.stride_tricks.sliding_window_view(data,51,axis=-1)
            coeff=np.fft.rfft((frames*np.hanning(51))[...,:50],axis=-1)[...,6]*2/25
            expected=np.abs(coeff) if kind==12 else np.angle(coeff,deg=True)
            expected[~np.isfinite(frames).all(axis=-1)]=np.nan
            np.testing.assert_allclose(actual[...,25:-25],expected,atol=2e-5)
            assert np.isnan(actual[...,:25]).all() and np.isnan(actual[...,-25:]).all()
            page.click('#inspectResult')
            with page.expect_download() as dl:
                page.click('#saveResult')
            params=json.loads(dl.value.path().read_text())['parameters']
            assert params['requestedHz']==31 and params['hz']==30 and params['binSpacingHz']==5
            ev('closeLab();clearProcess()')
    assert not errors,errors
    print('Offline 2D and 3D Hann bin selection, NumPy FFT, gaps and result QC passed.')
    browser.close()
