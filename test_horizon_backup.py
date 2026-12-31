"""Verify portable horizon recovery on synthetic regional and 2D surveys."""
import json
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

    def open_backup():
        ev('horizonPanel()')
        page.click('#backupHorizon')

    def save():
        with page.expect_download() as dl:
            page.click('#writeBackup')
        saved=Path(folder)/'horizons.json'
        dl.value.save_as(saved)
        return saved.read_bytes()

    state='[active,horizons.map(h=>[h.name,h.color,h.visible,Object.entries(h.values)])]'
    def review(raw,reason=None):
        before=ev(state)
        page.set_input_files('#backupInput',dict(name='horizons.json',mimeType='application/json',buffer=raw))
        if reason:
            wait("s=>$('backupState').textContent.includes(s)",arg=reason)
            assert page.is_hidden('#applyBackup')
        else:
            page.wait_for_selector('#applyBackup')
        assert ev(state)==before

    reopen()
    region(40)
    wait('!lab.open&&D.region&&volume')
    ev("pickHorizon(0,0);horizons[0].visible=false;horizonPanel()")
    page.fill('#hName','Base reflector')
    page.get_by_role('button',name='Add',exact=True).click()
    ev("closeLab();pickHorizon(25,5);pickHorizon(26,6);horizons[1].color='#cb7620'")
    expected=ev(state)
    open_backup()
    raw=save()
    data=json.loads(raw)
    assert data['layers'][0]['points']==[0,0] and data['layers'][1]['points']==[25,5,26,6]
    assert not {'headers','values','samples'}.intersection(data)
    data['layers'][0]['points']=[0,0,0,1]
    review(json.dumps(data).encode(),'repeated pick')
    review(b'{','Invalid JSON')
    page.reload()
    wait('D.demo')
    reopen()
    region(100)
    wait('!lab.open&&D.region')
    open_backup()
    review(raw,'region mismatch')
    page.keyboard.press('Escape')
    region(40)
    wait('!lab.open&&D.extent[0]===40')
    ev('pickHorizon(1,2);D.values[0]+=1')
    open_backup()
    review(raw,'backup mismatch')
    ev('D.values[0]-=1')
    before=ev(state)
    for w,h,t in [(1440,880,0),(1200,760,8),(1440,880,8),(1200,760,0)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({t})')
        review(raw)
        assert ev('lab.scrollWidth<=lab.clientWidth+1')
        shot(f'backup438-{w}-{t}')
        page.click('#leaveBackup')
        assert ev(state)==before
        page.click('#backupHorizon')
    review(raw)
    page.click('#applyBackup')
    assert ev(state)==expected and ev('picks===horizons[1].values&&!historyOps.length')
    page.click('#backupHorizon')
    ev('setTheme(8)')
    shot('saved438')
    page.reload()
    wait('D.demo')
    np.save(path,cube[0])
    page.set_input_files('#file',path)
    wait("D.name==='grid.npy'&&!D.preview&&!volume")
    ev('pickHorizon(4,3)')
    open_backup()
    raw=save()
    page.keyboard.press('Escape')
    ev('clearCurrent()')
    open_backup()
    review(raw)
    page.click('#applyBackup')
    assert ev('picks[4]===3')
    assert not errors,errors
    print('Regional and 2D backups, mismatch rejection, hidden picks, validation and cancellation passed.')
    browser.close()
