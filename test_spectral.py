"""Compare worker output with NumPy FFT on both sides of a tile boundary."""
import os
from pathlib import Path
import shutil
import sys
import time

import numpy as np
import segyio
from playwright.sync_api import sync_playwright


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport={'width':1280,'height':800})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    page.wait_for_function('D.demo')
    ev=page.evaluate
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    ev('processPanel(true)')
    page.select_option('#attr','12')
    page.fill('#spectralBin','25')
    page.click('button[onclick="applyProcess()"]')
    assert '1 to 24' in page.inner_text('#warning')
    ev("closeLab();warn('');processPanel(true)")
    page.select_option('#attr','12')
    assert '30.000 Hz' in page.inner_text('#spectralInfo')
    shot('setup410')
    start=time.perf_counter()
    page.click('button[onclick="applyProcess()"]')
    page.wait_for_function("processed && pipeline.includes('30.000 Hz')")
    print('Demo seconds',round(time.perf_counter()-start,3))
    ev('setTheme(8)')
    page.wait_for_timeout(350)
    shot('volume410')
    ev('toggleProcess()')
    assert ev('!processed')
    ev('toggleProcess()')
    assert ev('processed.length===D.values.length')

    n=ev('D.n')
    x=np.arange(n)
    data=np.array([2*np.cos(2*np.pi*6*x/50+.27),np.sin(2*np.pi*9*x/50),
                   np.random.default_rng(41).normal(size=n),np.zeros(n)],dtype='f')
    data[2,253]=np.nan
    ev("""a=>{clearProcess();D.values.set(a);D.values[2*D.n+253]=NaN;processPanel(true)}""",
       np.nan_to_num(data).ravel().tolist())
    page.select_option('#attr','12')
    page.click('button[onclick="applyProcess()"]')
    page.wait_for_function('!!processed')
    result=np.array(ev('Array.from(processed.slice(0,4*D.n))'),dtype=float).reshape(data.shape)
    frames=np.lib.stride_tricks.sliding_window_view(data,51,axis=1)
    weighted=frames*np.hanning(51)
    expected=np.full(data.shape,np.nan)
    expected[:,25:-25]=2*np.abs(np.fft.rfft(weighted[...,:50],axis=-1)[...,6])/25
    expected[:,25:-25][~np.isfinite(frames).all(axis=-1)]=np.nan
    np.testing.assert_array_equal(np.isnan(result),np.isnan(expected))
    np.testing.assert_allclose(result,expected,rtol=1e-5,atol=1e-6)
    np.testing.assert_allclose(result[0,25:-25],2,atol=1e-6)
    ev("usePool([0,1,2,3],'reference');exportPanel()")
    with page.expect_download() as dl:
        ev("exportData('npy')")
    np.testing.assert_array_equal(np.load(dl.value.path()).reshape(result.shape),result)
    ev("exportData('sgy')")
    assert 'Invalid sample' in page.inner_text('#warning')
    page.fill('#begin','25')
    page.fill('#end','200')
    with page.expect_download() as dl:
        ev("exportData('sgy')")
    with segyio.open(str(dl.value.path()),ignore_geometry=True) as f:
        np.testing.assert_array_equal(f.trace.raw[:],result[:,25:201])
        assert f.bin[segyio.BinField.Interval]==4000 and f.header[0][109]==100
        assert b'30.000 Hz' in dl.value.path().read_bytes()[:3200]
    page.reload()
    page.wait_for_function("D.demo")
    ev("setTheme(0);processPanel(true)")
    page.select_option('#attr','13')
    page.fill('#spectralBin','5')
    assert '25.000 Hz' in page.inner_text('#spectralInfo')
    assert not page.is_visible('#clipTools')
    shot('setup420')
    start=time.perf_counter()
    page.click('button[onclick="applyProcess()"]')
    page.wait_for_function("processed && pipeline.includes('Phase') && clip===180")
    print('Phase seconds',round(time.perf_counter()-start,3))
    ev('setTheme(8)')
    page.wait_for_timeout(350)
    assert 'Spectral phase (°)' in ev('describeSample(B,A,166)')
    shot('volume420')
    ev('toggleProcess()')
    assert 'Raw amplitude' in ev('describeSample(B,A,166)')

    # Odd bins distinguish center phase from a window-start FFT (180 deg apart).
    angle=2*np.pi*5*x/50+np.deg2rad(179.9)
    tone=np.cos(angle)
    traces=np.array([tone,-tone,1e-15*tone,np.zeros(n),np.ones(n),
                     1+.001*tone,1+.003*tone,np.random.default_rng(45).normal(size=n)],dtype='f')
    traces[-1,281]=np.nan
    ev("""a=>{clearProcess();D.values.set(a);D.values[7*D.n+281]=NaN;processPanel(true)}""",
       np.nan_to_num(traces).ravel().tolist())
    page.select_option('#attr','13')
    page.fill('#spectralBin','5')
    page.click('button[onclick="applyProcess()"]')
    page.wait_for_function('!!processed')
    ev("usePool([0,1,2,3,4,5,6,7],'phase');exportPanel()")
    with page.expect_download() as dl:
        ev("exportData('npy')")
    phase=np.load(dl.value.path()).reshape(traces.shape)
    frames=np.lib.stride_tricks.sliding_window_view(traces,51,axis=1)
    weighted=frames*np.hanning(51)
    coeff=np.fft.rfft(np.roll(weighted[...,:50],-25,axis=-1),axis=-1)[...,5]
    valid=np.isfinite(frames).all(axis=-1)&(abs(coeff)>.001*np.abs(weighted).sum(axis=-1))
    reference=np.full(traces.shape,np.nan)
    reference[:,25:-25]=np.where(valid,np.angle(coeff,deg=True),np.nan)
    np.testing.assert_array_equal(np.isnan(phase),np.isnan(reference))
    assert np.isnan(phase[3:6]).all() and np.isfinite(phase[6,25:-25]).all()
    error=np.nanmax(abs((phase-reference+180)%360-180))
    analytic=np.max(abs((phase[0,25:-25]-np.rad2deg(angle[25:-25])+180)%360-180))
    assert max(error,analytic)<.01,(error,analytic)
    print('Phase circular error in degrees, FFT and analytic',error,analytic)
    assert not errors,errors
    print('Maximum absolute error',np.nanmax(np.abs(result-expected)),browser.version)
    browser.close()
