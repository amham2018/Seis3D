"""Switch workspaces without losing the active survey or controls."""
import os
from pathlib import Path
import shutil
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    t=browser.new_page(viewport=dict(width=2048,height=1102))
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.set_default_timeout(15000)
    ev=t.evaluate
    def shot(label):
        if os.getenv('SEIS3D_LOG_DIR'):
            t.mouse.move(0,0)
            t.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(label+'470.png'))
    t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    t.wait_for_function('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    t.context.set_offline(True)
    ev('setPalette(1)')
    t.click('#nextA')
    state=ev('[D.name,A,B,Z]')
    for k,layout in enumerate(['combined','interpret','rail','ribbon']):
        t.click('#settingsBtn')
        t.select_option('#ui_layout',str(k))
        if k==0:
            shot('preferences')
        t.click('#uiSave')
        assert ev('document.body.dataset.layout')==layout
        assert ev('[D.name,A,B,Z]')==state
        assert ev("$('stage').clientHeight>700")
        shot(layout)
        if k==2:
            assert not t.is_visible('#dock')
            t.keyboard.press('F9')
            assert t.is_visible('#dock')
            t.keyboard.press('F9')
        if k==3:
            assert t.is_visible('#sliceStrip #nA') and not t.is_visible('#inspector')
        ev('switchTab(1)')
        t.wait_for_timeout(180)
        shot(layout+'Section')
        ev('switchTab(0)')
        for w in [1280,1024,768,390,2048]:
            t.set_viewport_size(dict(width=w,height=1102 if w==2048 else 800))
            t.wait_for_timeout(100)
            assert ev('document.documentElement.scrollWidth<=innerWidth'),(k,w)
            assert t.is_visible('#nA') or (k==2 and not t.is_visible('#dock'))
        print(layout,'passed',flush=True)
    t.reload()
    t.wait_for_function('D.demo')
    assert ev("document.body.dataset.layout==='ribbon'")
    t.keyboard.press('Control+,')
    t.select_option('#ui_layout','2')
    t.keyboard.press('Escape')
    t.wait_for_function("document.body.dataset.layout==='ribbon'")
    t.keyboard.press('Control+k')
    t.fill('#commandText','process attr')
    shot('search')
    t.press('#commandText','Enter')
    t.wait_for_selector('#attr')
    shot('result')
    assert not errors,errors
    browser.close()
    print('Command search, rollback and offline reload passed.')
