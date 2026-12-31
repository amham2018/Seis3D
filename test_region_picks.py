"""Protect hidden and active horizon picks across indexed region changes."""
import csv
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

    def shot(name):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.wait_for_timeout(150)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

    def region(y):
        if not ev('lab.open'):
            ev('surveyPanel()')
        for field,value in zip(['iy0','iy1','ix0','ix1'],[y,y+22,15,38]):
            page.fill('#'+field,str(value))
        page.click('#loadRegion')

    reopen()
    region(40)
    wait('!lab.open&&D.region&&volume')
    ev("pickHorizon(0,0);horizons[0].visible=false;horizonPanel()")
    page.fill('#hName','Base reflector')
    page.get_by_role('button',name='Add',exact=True).click()
    ev('closeLab();pickHorizon(25,5);pickHorizon(26,6)')
    state='[D.region,D.values[0],trace,A,B,Z,historyOps.length,active,horizons]'
    before=ev(state)
    for w,h,t in [(1440,880,0),(1200,760,8),(1440,880,8),(1200,760,0)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({t})')
        region(100)
        assert ev("document.activeElement.id==='stayWindow'")
        assert page.locator('.pickLedger>div').count()==2
        assert '100–122' in page.inner_text('.pickRoute')
        assert ev('lab.scrollWidth<=lab.clientWidth+1')
        shot(f'guard437-{w}-{t}')
        page.click('#stayWindow')
        assert ev(state)==before
    ev('surveyPanel()')
    page.get_by_role('button',name='First window',exact=True).click()
    assert 'First window' in page.inner_text('.pickRoute')
    page.keyboard.press('Escape')
    assert ev(state)==before
    ev('setTheme(8)')
    region(100)
    with page.expect_download() as dl:
        page.click('#exportWindowPicks')
    saved=Path(folder)/'horizons.csv'
    dl.value.save_as(saved)
    with saved.open() as f:
        rows=list(csv.reader(f))[1:]
    assert [row[:5] for row in rows]==[['Horizon 1','1','40','15','0'],
        ['Base reflector','26','41','16','5'],['Base reflector','27','41','17','6']],rows
    assert ev(state)==before
    shot('export437')
    page.click('#discardWindowPicks')
    wait('!lab.open&&D.extent[0]===100')
    assert ev('D.values[0]')==cube[100,15,0] and ev('!picks.length')
    region(40)
    wait('!lab.open&&D.extent[0]===40')
    ev('horizonPanel()')
    page.set_input_files('#hFile',saved)
    wait('horizons.length===2')
    assert ev('horizons.map(h=>Object.entries(h.values))')==[[['0',0]],[['25',5],['26',6]]]
    assert not errors,errors
    print('Region guard, first window, hidden picks, sample zero and CSV round trip passed.')
    browser.close()
