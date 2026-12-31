"""Offline processing backup, conflict preview and non-destructive import."""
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
        assert 'Saved locally' in page.inner_text('#presetStatus'),page.inner_text('#warning')

    key='seis3d.processing.v1'
    def stored():
        return ev('k=>JSON.parse(localStorage.getItem(k)||"[]")',key)
    def choose(payload):
        page.set_input_files('#presetFile',dict(name='presets.json',mimeType='application/json',buffer=payload))
    presets(16)
    page.fill('#gainLimit','8')
    save('Shallow events')
    for i,title in [(18,'Fault review'),(12,'Target 30 Hz')]:
        page.select_option('#attr',str(i))
        save(title)
    with page.expect_download() as dl:
        page.click('#exportPresets')
    raw=dl.value.path().read_bytes()
    data=json.loads(raw)
    assert data['schema']=='seis3d.presets.v1' and ev('D.name') not in raw.decode()
    assert data['presets'][0]['settings']['gainLimit']==8
    original=stored()
    ev('closeLab();localStorage.removeItem("seis3d.processing.v1")')
    page.reload()
    page.wait_for_function('D.demo')
    presets(16)
    page.fill('#gainLimit','5')
    save('SHALLOW EVENTS')
    local=stored()
    for width,height,theme in [(1200,760,0),(1440,880,8),(1440,880,0),(1200,760,8)]:
        page.set_viewport_size(dict(width=width,height=height))
        ev(f'setTheme({theme})')
        choose(raw)
        page.wait_for_selector('#presetReview:visible')
        assert page.locator('#presetRows input').first.is_disabled()
        assert '2 selected' in page.inner_text('#mergeCount')
        if theme==8:
            page.locator('#presetRows input').last.uncheck()
            assert '1 selected' in page.inner_text('#mergeCount')
        assert ev('methodEditor.scrollWidth<=methodEditor.clientWidth+1')
        page.wait_for_timeout(160)
        shot(f'transfer434-{width}-{theme}')
        page.click('#cancelPresets')
        assert stored()==local
    for bad in [b'X'*65537,b'null',raw.replace(b'"gainLimit": 8',b'"gainLimit": -1'),
                raw.replace(b'"gainLimit": 8',b'"gainLimit": 8,"unknown":1')]:
        choose(bad)
        page.wait_for_function("!!$('warning').textContent")
        assert stored()==local and not page.is_visible('#presetReview')
    choose(raw)
    page.click('#mergePresets')
    assert stored()==local+original[1:]
    assert ev("!processed&&num('attr')===16&&num('gainLimit')===5")
    choose(raw)
    page.wait_for_selector('#presetReview:visible')
    assert page.is_disabled('#mergePresets')
    page.click('#cancelPresets')
    ev('closeLab();localStorage.removeItem("seis3d.processing.v1")')
    presets(7)
    choose(raw)
    page.click('#mergePresets')
    assert stored()==original
    full=[dict(original[0],name='Local '+str(i)) for i in range(31)]
    ev('closeLab()')
    ev('a=>localStorage.setItem(a[0],JSON.stringify(a[1]))',[key,full])
    presets(7)
    choose(raw)
    page.wait_for_selector('#presetReview:visible')
    assert page.is_disabled('#mergePresets') and 'Deselect 2' in page.inner_text('#mergeCount')
    for i in (1,2):
        page.locator('#presetRows input').nth(i).uncheck()
    page.click('#mergePresets')
    assert stored()==full+original[:1]
    assert not errors,errors
    print('Backup, cancellation, case conflicts, invalid fields, size cap and exact restore passed.')
    browser.close()
