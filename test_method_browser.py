"""Offline processing method navigation, large type, filtering and narrow fallback."""
import os
from pathlib import Path
import shutil
import sys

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
    page.set_default_timeout(8000)
    press=page.keyboard.press
    for width,height,theme in [(1440,880,0),(1200,760,8),(1200,760,0),(1440,880,8),(1024,650,8)]:
        page.set_viewport_size(dict(width=width,height=height))
        ev(f"applyInterface({{...uiDefaults,size:{4 if width<1400 else 1},density:2}});setTheme({theme});processPanel(true)")
        assert ev("new Set([...methodList.querySelectorAll('button')].map(b=>b.dataset.method)).size===attributeNames.length")
        press('Control+f')
        assert ev("document.activeElement===methodSearch")
        page.fill('#methodSearch','nonsense')
        assert page.inner_text('#methodCount')=='No matching methods'
        press('Enter')
        assert ev("num('attr')===7&&!processed")
        press('Escape')
        assert ev("lab.open&&!methodSearch.value")
        page.fill('#methodSearch','automatic gain')
        press('Enter')
        assert ev("num('attr')===16&&!processed")
        page.fill('#gainLimit','14')
        if width==1440:
            page.wait_for_timeout(180)
            shot(f'gain432-{theme}')
        press('Control+f')
        page.fill('#methodSearch','spectral')
        press('ArrowDown')
        press('End')
        press('Enter')
        assert ev("num('attr')===13&&!processed")
        press('Home')
        press('Enter')
        assert ev("num('attr')===12")
        if width==1440:
            press('Escape')
        page.wait_for_timeout(180)
        shot(f'method432-{width}-{theme}')
        for kind in (16,11,0,12,18):
            page.select_option('#attr',str(kind))
            if kind==16:
                assert page.input_value('#gainLimit')=='14'
            assert ev("""()=>{
              const apply=document.querySelector('button[onclick="applyProcess()"]').getBoundingClientRect()
              return [methodEditor,methodList].every(b=>b.scrollWidth<=b.clientWidth+1)
                &&apply.bottom<=innerHeight && apply.top>=methodEditor.getBoundingClientRect().bottom-1
                &&methodEditor.scrollTop===0
            }"""),(width,kind)
        ev("closeLab()")
    page.set_viewport_size(dict(width=800,height=680))
    ev('processPanel(true)')
    assert not page.is_visible('#methodSearch')
    page.select_option('#attr','8')
    assert ev("num('attr')===8")
    assert not errors,errors
    print('Method browser, keyboard selection, large type, action visibility and narrow fallback passed.')
    browser.close()
