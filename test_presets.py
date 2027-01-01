"""Local processing presets, offline reload, sampling compatibility and explicit Apply."""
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
    def presets(kind):
        ev(f'processPanel(true,{kind})')
        page.click('#processingPresets summary')

    def save(title):
        page.fill('#presetName',title)
        page.click('#savePreset')
        assert 'Saved locally · '+title == page.inner_text('#presetStatus'),page.inner_text('#warning')

    presets(16)
    page.fill('#gainLimit','9')
    page.fill('#windowRadius','3')
    page.fill('#rmsCoverage','75')
    save('Shallow events')
    page.click('#savePreset')
    assert 'unique' in page.inner_text('#warning')
    for i in range(20):
        page.select_option('#attr',str(i))
        if i in [11,18]:
            page.fill('#minBins','6')
        if i in (5,6):
            page.fill('#phaseFloor',str(i+1))
        if i==12:
            page.fill('#spectralTarget','32')
        save('Method '+str(i))
    assert not ev('!!processed')
    key='seis3d.processing.v1'
    raw=ev('k=>localStorage.getItem(k)',key)
    assert len(json.loads(raw))==21 and ev('D.name') not in raw
    with page.expect_download() as backup:
        page.click('#exportPresets')
    ev('k=>localStorage.removeItem(k)',key)
    page.reload()
    page.wait_for_function('D.demo')
    presets(7)
    page.set_input_files('#presetFile',backup.value.path())
    page.click('#mergePresets')
    assert json.loads(ev('k=>localStorage.getItem(k)',key))==json.loads(raw)
    for i in range(20):
        page.select_option('#presetList',str(i+1))
        page.click('#loadPreset')
        assert ev("num('attr')")==i and 'Loaded' in page.inner_text('#presetStatus'),page.inner_text('#warning')
        if i in (5,6):
            assert page.input_value('#phaseFloor')==str(i+1)
        if i==12:
            assert page.input_value('#spectralTarget')=='32'
    for w,h,theme in [(1440,880,0),(1200,760,8),(1200,760,0),(1440,880,8)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme})')
        page.select_option('#presetList','0' if theme==0 else '19')
        page.click('#loadPreset')
        assert ev('!processed && methodEditor.scrollWidth<=methodEditor.clientWidth+1')
        assert ('Limit 9×' if theme==0 else '≥6 bins') in page.inner_text('#presetStatus')
        page.wait_for_timeout(180)
        shot(f'preset433-{w}-{theme}')
    ev('closeLab()')
    def load(name,step,n=16):
        data=np.arange(6*n,dtype='f4').reshape(6,n)+1
        buf=io.BytesIO()
        np.save(buf,data)
        axes=dict(schema='seis3d.axes.v1',shape=data.shape,inline=[5,1],crossline=[100,1],vertical=[0,step,'ms'])
        page.set_input_files('#file',[dict(name=name,mimeType='application/octet-stream',buffer=buf.getvalue()),
            dict(name=name+'.json',mimeType='application/json',buffer=json.dumps(axes).encode())])
        page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
        presets(7)
        page.select_option('#presetList','0')
        page.click('#loadPreset')
        return data
    load('Other.npy',2)
    assert 'Sampling mismatch' in page.inner_text('#warning') and ev("num('attr')===7")
    ev('closeLab()')
    data=load('Line.npy',4)
    assert ev("!processed&&num('attr')===16&&num('gainLimit')===9&&num('rmsCoverage')===75")
    page.select_option('#presetList','19')
    page.click('#loadPreset')
    assert 'regular' in page.inner_text('#warning') and ev("num('attr')===16")
    page.select_option('#presetList','18')
    page.click('#loadPreset')
    ev('applyProcess()')
    assert 'ordered' in page.inner_text('#warning')
    page.select_option('#presetList','0')
    page.click('#loadPreset')
    ev('applyProcess()')
    page.wait_for_function('!!processed')
    a=data.astype(float)
    ref=np.empty_like(a)
    for j in range(16):
        rms=np.sqrt(np.mean(a[:,max(0,j-3):j+4]**2,axis=1))
        ref[:,j]=a[:,j]/np.maximum(rms,np.sqrt(np.mean(a*a,axis=1))/9)
    np.testing.assert_allclose(ev('Array.from(processed)'),ref.ravel(),rtol=1e-6)
    presets(7)
    page.select_option('#presetList','0')
    page.click('#deletePreset')
    assert ev('k=>localStorage.getItem(k)',key)==raw
    page.click('#deletePreset')
    assert len(json.loads(ev('k=>localStorage.getItem(k)',key)))==20
    ev("closeLab();localStorage.setItem('seis3d.processing.v1','bad')")
    presets(7)
    assert page.is_disabled('#savePreset') and not errors,errors
    print('All 20 methods saved and recalled, mismatch guards and NumPy RMS AGC passed.')
    browser.close()
