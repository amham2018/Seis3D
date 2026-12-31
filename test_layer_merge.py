"""Selective horizon import keeps the active interpretation and pick history."""
import os
from pathlib import Path
import shutil
import sys
import tempfile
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
    page.set_default_timeout(9000)
    ev("""pickHorizon(0,2);horizons[0].name='Top chalk'
        horizons.push({name:'Upper sand',visible:false,color:'#cf8423',values:[0,10,15]},
                      {name:'Base reservoir',visible:true,color:'#209abc',values:[20,21]})
        horizonPanel()""")
    page.click('#backupHorizon')
    with page.expect_download() as dl:
        page.click('#writeBackup')
    path=Path(folder)/'horizons.json'
    dl.value.save_as(path)
    page.reload()
    wait('D.demo')
    ev("horizons[0].name='Top Chalk';pickHorizon(0,12)")
    state='[active,Object.entries(picks),historyOps,horizons[0]]'
    before=ev(state)

    def choose():
        ev('horizonPanel()')
        page.click('#backupHorizon')
        page.set_input_files('#backupInput',path)
        page.click('#chooseLayers')
        assert page.is_hidden('#applyBackup')
        assert page.is_disabled('#chooseLayers')
        assert page.get_by_label('Add Top chalk',exact=True).is_disabled()

    def shot(w,h,t):
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({t})')
        assert ev('lab.scrollWidth<=lab.clientWidth+1')
        if os.getenv('SEIS3D_LOG_DIR'):
            page.wait_for_timeout(180)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'merge439-{w}-{t}.png')

    choose()
    page.keyboard.press('Space')
    assert page.get_by_label('Add Upper sand').is_checked()
    shot(1440,880,0)
    shot(1200,760,8)
    page.click('#leaveBackup')
    assert ev(state)==before and ev('horizons.length===1')
    ev("""for(let i=1;i<=10;i++)horizons.push({name:'Local '+i,color:'#109466',visible:true,values:[]})""")
    choose()
    page.get_by_label('Add Upper sand').check()
    page.get_by_label('Add Base reservoir').check()
    assert page.is_disabled('#chooseLayers') and '12-layer' in page.inner_text('#backupState')
    shot(1200,760,0)
    shot(1440,880,8)
    page.get_by_label('Add Base reservoir').uncheck()
    page.click('#chooseLayers')
    assert ev(state)==before and ev('picks===horizons[0].values&&horizons.length===12')
    assert ev('horizons[11]')==dict(name='Upper sand',color='#cf8423',visible=False,values=[0,10,15])
    assert not errors,errors
    print('Selective recovery, keyboard selection, cancellation, name conflicts and capacity passed.')
    browser.close()
