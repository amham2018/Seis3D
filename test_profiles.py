"""Offline desktop profile storage, restoration and separation from survey state."""
import os
from pathlib import Path
import shutil
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    t=browser.new_page(viewport=dict(width=1440,height=880))
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.set_default_timeout(15000)
    ev=t.evaluate
    def shot(label):
        if os.getenv('SEIS3D_LOG_DIR'):
            t.mouse.move(0,0)
            t.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(label+'421.png'))
    t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    t.wait_for_function('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    t.context.set_offline(True)
    def manager():
        t.keyboard.press('Control+Shift+Comma')
        t.wait_for_selector('#profileDesk')

    def save(label):
        t.fill('#profileName',label)
        t.click('#profileAdd')

    def check():
        assert ev("""()=>{const b=document.querySelector('.windowBody')
          return b.scrollWidth<=b.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth}""")

    t.focus('#rightSplit')
    t.keyboard.press('ArrowLeft')
    t.click('#menus button:text-is("Window")')
    t.click('#popup button:has-text("Desktop layouts")')
    save('Interpretation')
    save('interpretation')
    assert 'already used' in t.inner_text('#warning')
    t.keyboard.press('Escape')
    t.click('#settingsBtn')
    t.select_option('#ui_layout','2')
    t.select_option('#ui_size','2')
    t.select_option('#ui_theme','8')
    t.click('#uiSave')
    manager()
    save('Section review')
    t.click('#profileList button:first-child')
    check()
    shot('compare')
    t.keyboard.press('Escape')
    t.reload()
    t.wait_for_function('D.demo')
    assert ev("themeIndex===8&&uiState.layout===2&&uiState.size===2")
    ev('setPalette(1);switchTab(1)')
    state=ev('[D.name,A,B,Z,tab,palette.selectedIndex]')
    manager()
    assert ev("profileList.children.length===2")
    assert ev("!localStorage.getItem('seis3d.desktops.v1').includes(D.name)")
    t.keyboard.press('Enter')
    t.wait_for_function('!lab.open')
    assert ev("themeIndex===0&&uiState.layout===0&&rightSplit.getAttribute('aria-valuenow')==='264'")
    assert ev('[D.name,A,B,Z,tab,palette.selectedIndex]')==state
    t.reload()
    t.wait_for_function('D.demo')
    assert ev("themeIndex===0&&uiState.layout===0&&inspector.offsetWidth===264")
    manager()
    shot('dark')
    t.keyboard.press('Escape')
    t.set_viewport_size(dict(width=1200,height=760))
    manager()
    t.keyboard.press('ArrowDown')
    assert t.get_attribute('#profileList button:last-child','aria-pressed')=='true'
    check()
    shot('select')
    before=ev('JSON.stringify(localStorage)')
    ev('''() => {
      const write=Storage.prototype.setItem
      Storage.prototype.setItem=function(k,v){
        if(k==='seis3d.inspector'){
          Storage.prototype.setItem=write
          throw Error('Simulated quota failure')
        }
        write.call(this,k,v)
      }
    }''')
    t.click('#profileApply')
    assert 'Cannot save' in t.inner_text('#warning')
    assert ev('JSON.stringify(localStorage)')==before
    assert ev('themeIndex===0&&uiState.layout===0')
    t.focus('#profileList button:last-child')
    t.keyboard.press('Enter')
    t.wait_for_function('!lab.open')
    assert ev("themeIndex===8&&uiState.layout===2&&dock.contains(gain)")
    manager()
    check()
    shot('light')
    t.click('#profileUpdate')
    t.click('#profileUpdate')
    t.click('#profileRemove')
    assert ev('profileList.children.length===2')
    t.click('#profileRemove')
    assert ev('profileList.children.length===1')
    t.set_viewport_size(dict(width=390,height=760))
    check()
    t.keyboard.press('Escape')
    ev("localStorage.setItem('seis3d.desktops.v1','[{}]')")
    t.keyboard.press('Control+Shift+Comma')
    assert 'could not be read' in t.inner_text('#lab')
    assert not errors,errors
    print('Offline named profiles, keyboard restore, restart, deletion and survey isolation passed.')
    browser.close()
