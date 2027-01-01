"""Offline filter preview and independent NumPy Fourier reference."""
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
    page.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/').split('#')[0]+'#nordbank')
    page.wait_for_function('D.demo')
    ev=page.evaluate
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    page.set_default_timeout(10000)
    apply='button[onclick="applyProcess()"]'
    for w,h,theme in [(1440,880,0),(1200,760,8),(1200,760,0),(1440,880,8)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme});processPanel()')
        assert 'Nyquist 125 Hz' in page.inner_text('#filterStatus')
        page.fill('#high','-5')
        page.click(apply)
        assert 'Nyquist' in page.inner_text('#warning')
        page.fill('#low','25.01')
        page.fill('#high','25.1')
        assert 'No FFT bins' in page.inner_text('#filterStatus')
        page.fill('#low','25')
        page.fill('#high','48')
        page.fill('#taper','26')
        assert not page.is_visible('#filterPlot')
        page.fill('#taper','10')
        page.fill('#notch','124')
        assert 'notch width' in page.inner_text('#filterStatus')
        page.fill('#notch','35')
        page.fill('#band','0.01')
        assert 'misses' in page.inner_text('#filterStatus')
        page.fill('#band','4')
        if not theme:
            page.fill('#notch','0')
        assert page.is_visible('#filterPlot')
        assert ev("()=>{const b=document.querySelector('.windowBody');return b.scrollWidth<=b.clientWidth+1}")
        plot=page.locator('#filterPlot')
        plot.focus()
        page.keyboard.press('End')
        assert '125 Hz' in page.inner_text('#filterReadout')
        page.keyboard.press('Home')
        page.keyboard.press('ArrowRight')
        assert 'Bin 1 ·' in page.inner_text('#filterReadout')
        width=plot.bounding_box()['width']
        freq=35 if theme else 20
        plot.click(position=dict(x=width*(84+1040*freq/125)/1200,y=30))
        assert abs(int(plot.get_attribute('data-bin'))-round(freq*256/125))<=1
        shot(f'filter424-{w}-{theme}')
        ev('closeLab()')

    for n in [256,203]:
        data=np.random.default_rng(n).normal(size=(4,n)).astype('f4')
        data[0]=0
        data[0,0]=1
        data[1,8]=np.nan
        data[2,10]=np.inf
        buf=io.BytesIO()
        np.save(buf,data)
        name=f'line{n}.npy'
        page.set_input_files('#file',dict(name=name,mimeType='application/octet-stream',buffer=buf.getvalue()))
        page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
        ev('processPanel()')
        page.fill('#low','20')
        page.click(apply)
        assert 'actual sampling' in page.inner_text('#warning')
        for key,v in dict(dtp=2,high=120,taper=10,phase=180,notch=50,band=8).items():
            page.fill('#'+key,str(v))
        if n==256:
            page.focus('#filterPlot')
            page.keyboard.press('Home')
            for _ in range(8):
                page.keyboard.press('ArrowRight')
            expected_db=20*np.log10(np.sin(np.pi/2*(8*500/256-10)/10)**2)
            assert f'Output {expected_db:.2f} dB' in page.inner_text('#filterReadout')
        page.click(apply)
        page.wait_for_function('!!processed')
        actual=np.array(ev('Array.from(processed)'),float).reshape(data.shape)
        freq=np.fft.rfftfreq(256,0.002)
        gain=np.interp(freq,[0,10,20,120,130,250],[0,0,1,1,0,0])
        gain=np.sin(gain*np.pi/2)**2
        gain[np.abs(freq-50)<4]=0
        raw=np.where(np.isfinite(data),data,0).astype(float)
        expected=np.fft.irfft(-np.fft.rfft(raw,n=256)*gain)[:,:n]
        expected[~np.isfinite(data)]=np.nan
        np.testing.assert_allclose(actual,expected,atol=2e-6)
        page.click('#inspectResult')
        with page.expect_download() as dl:
            page.click('#saveResult')
        opt=json.loads(dl.value.path().read_text())['parameters']
        assert opt['taper']==10 and opt['intervalMs']==2
        ev('closeLab();clearProcess()')
    assert not errors,errors
    print('Filter response, missing samples, timing, phase, padding and QC settings passed.')
    browser.close()
