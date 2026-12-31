"""Recall two indexed extracts without changing data until the user opens one."""
import os
from pathlib import Path
import shutil
import sys
import tempfile
import numpy as np
from playwright.sync_api import sync_playwright


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait, ev = page.wait_for_function, page.evaluate
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    cube = np.arange(601*500*8, dtype='f4').reshape(601,500,8)
    path = Path(folder)/'grid.npy'

    page.set_default_timeout(8000)
    np.save(path,cube)
    def reopen():
        page.set_input_files('#file',path)
        wait("D.name==='grid.npy'&&!D.preview&&!D.region")
        ev('surveyPanel();indexSource()')

    def manager(i):
        ev('viewManager()')
        page.locator('#viewRows button').nth(i).click()

    def shot(name):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.wait_for_timeout(150)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

    bounds=[[40,62,15,38],[100,140,180,210]]
    reopen()
    for i,area in enumerate(bounds):
        if i:
            ev('surveyPanel()')
        for field,value in zip(['iy0','iy1','ix0','ix1'],area):
            page.fill('#'+field,str(value))
        page.click('#loadRegion')
        wait('!lab.open&&volume&&D.region')
        manager(i)
        page.click('#saveView')
        wait("!$('saveView').disabled")
        assert 'Saved ·' in page.inner_text('#viewStatus')
        page.keyboard.press('Escape')

    page.reload()
    wait('D.demo')
    reopen()
    assert page.locator('#savedRegion option').count()==3
    page.select_option('#savedRegion','2')
    assert '41 IL × 31 XL' in page.inner_text('#regionSize')
    page.keyboard.press('Escape')
    assert ev('!D.region&&!lab.open')
    for w,h,t in [(1200,760,8),(1440,880,0),(1440,880,8),(1200,760,0)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({t});surveyPanel()')
        page.select_option('#savedRegion','1')
        assert ev("['iy0','iy1','ix0','ix1'].map(id=>num(id))") == bounds[0]
        page.locator('#loadRegion').scroll_into_view_if_needed()
        assert page.input_value('#savedRegion')=='1'
        assert ev('lab.scrollWidth<=lab.clientWidth+1')
        shot(f'recall436-{w}-{t}')
        page.keyboard.press('Escape')
    ev('surveyPanel()')
    page.select_option('#savedRegion','1')
    page.click('#loadRegion')
    wait('!lab.open&&D.region')
    assert ev('D.values[0]')==cube[40,15,0]
    manager(1)
    page.click('#restoreView')
    wait("!$('restoreView').disabled")
    assert 'mismatch' in page.inner_text('#viewStatus')
    assert ev('D.values[0]')==cube[40,15,0]
    page.keyboard.press('Escape')
    ev('surveyPanel()')
    page.select_option('#savedRegion','2')
    page.click('#loadRegion')
    wait('!lab.open&&D.region')
    manager(1)
    assert '100 → 140' in page.inner_text('#viewStatus')
    shot('slots436')
    page.click('#restoreView')
    wait('!lab.open')
    assert ev('D.values[0]')==cube[100,180,0]
    assert not errors,errors
    print('Offline bounds recall, cancellation, wrong extract refusal and restoration passed.')
    browser.close()
