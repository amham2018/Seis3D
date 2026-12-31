"""Verify physical gate conversions, cursor inspection and applied RMS AGC offline."""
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
    for theme,w,h in [(0,1440,880),(8,1200,760),(8,1440,880),(0,1200,760)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme});processPanel(true,16)')
        page.fill('#gateSpan','100')
        assert page.input_value('#windowRadius')=='13'
        assert '27 samples · 104 ms' in page.inner_text('#gateSize')
        page.focus('#gainPlot')
        page.keyboard.press('Home')
        assert 'Gate 0–13' in page.inner_text('#gainCaption')
        if theme==8 and w==1200:
            shot('edge423')
        page.keyboard.press('ArrowRight')
        assert 'Gate 0–14' in page.inner_text('#gainCaption')
        assert ev('Z')==166
        page.click('#gainPlot',position=dict(x=255,y=56))
        assert ev('Number(gainPlot.dataset.center)>14')
        assert ev("()=>{const b=document.querySelector('.windowBody');return b.scrollWidth<=b.clientWidth+1}")
        shot(f'gate423-{w}-{theme}')
        page.fill('#windowRadius','6')
        assert page.input_value('#gateSpan')=='48'
        page.fill('#gateSpan','-1')
        page.click('button[onclick="applyProcess()"]')
        assert 'Radius' in page.inner_text('#warning')
        ev('closeLab()')

    for kind,theme,w,h in [(17,8,1440,880),(18,0,1200,760)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme});processPanel(true,{kind})')
        page.fill('#gateSpan','80')
        page.fill('#minComplete','75')
        assert page.input_value('#windowRadius')=='10'
        assert '16 of 21 complete' in page.inner_text('#coverageNote')
        assert not page.is_visible('#gainLimit')
        shot('spatial423-'+str(kind))
        ev('closeLab()')
    data=np.arange(96,dtype='f4').reshape(6,16)-36
    data[0,2]=np.nan
    buf=io.BytesIO()
    np.save(buf,data)
    def load(name,axis=None):
        files=[dict(name=name,mimeType='application/octet-stream',buffer=buf.getvalue())]
        if axis:
            axes=dict(schema='seis3d.axes.v1',shape=data.shape,inline=[5,1],crossline=[100,1],vertical=axis)
            files.append(dict(name=name+'.json',mimeType='application/json',buffer=json.dumps(axes).encode()))
        page.set_input_files('#file',files)
        page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
        ev('processPanel(true,16)')

    load('index.npy')
    assert not page.is_visible('#gateSpan')
    assert 'Sample index only' in page.inner_text('#gateSize')
    ev('closeLab()')
    load('depth.npy',[100,2.5,'m'])
    assert 'Span (m)' in page.inner_text('#spanField')
    page.fill('#gateSpan','15')
    assert page.input_value('#windowRadius')=='3'
    ev('closeLab()')
    load('time.npy',[-4,2,'ms'])
    page.fill('#gateSpan','9')
    page.fill('#gainLimit','0')
    assert page.input_value('#windowRadius')=='2'
    page.click('button[onclick="applyProcess()"]')
    page.wait_for_function('!!processed')
    got=np.array(ev('Array.from(processed)'),float).reshape(data.shape)
    ref=np.empty_like(data,dtype=float)
    for k in range(16):
        gate=data[:,max(0,k-2):k+3].astype(float)
        ref[:,k]=data[:,k]/np.sqrt(np.nanmean(gate**2,axis=1))
    np.testing.assert_allclose(got,ref,rtol=1e-6)
    page.click('#inspectResult')
    with page.expect_download() as dl:
        page.click('#saveResult')
    gate=json.loads(dl.value.path().read_text())['parameters']['gate']
    assert gate==dict(unit='ms',step=2,requestedSpan=9,appliedSpan=8,samples=5,maxSamples=5)
    assert not errors,errors
    print('Time, depth, indexed gates, preview, NumPy reference and QC record passed.')
    browser.close()
