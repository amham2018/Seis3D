"""Workstation preferences, dialog layout, keyboard and offline persistence."""
from pathlib import Path
import os
import shutil
import sys

from playwright.sync_api import sync_playwright


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1360,height=850))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/').split('#')[0]+'#nordbank')
    page.wait_for_function('D.demo')
    page.set_default_timeout(10000)
    ev=page.evaluate
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)

    def capture(name):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'430.png'))

    def check(panel):
        overflow=ev("""()=>{
          const b=lab.querySelector('.windowBody')
          return [b.scrollWidth-b.clientWidth,lab.scrollWidth-lab.clientWidth,
            document.documentElement.scrollWidth-innerWidth]
        }""")
        assert max(overflow)<=1,(panel,overflow)

    page.click('#settingsBtn')
    check('Settings')
    capture('settings')
    original=ev('[themeIndex,uiState,D.name,A,B,Z]')
    page.select_option('#ui_theme','8')
    page.select_option('#ui_size','4')
    assert ev("themeIndex===8 && getComputedStyle(lab).fontSize==='16px'")
    page.keyboard.press('Escape')
    page.wait_for_function("!lab.open && themeIndex===0")
    assert ev('[themeIndex,uiState,D.name,A,B,Z]')==original
    ev('processPanel()')
    page.fill('#low','12')
    box=page.locator('#lab').bounding_box()
    page.mouse.move(box['x']+90,box['y']+16)
    page.mouse.down()
    page.mouse.move(box['x']+165,box['y']+31,steps=5)
    page.mouse.up()
    assert page.locator('#lab').bounding_box()['x']>box['x']+50
    capture('process')
    page.click('#lab .expandWindow')
    assert ev('lab.clientWidth>innerWidth-24')
    page.click('#lab .expandWindow')
    assert page.input_value('#low')=='12'
    page.click('#lab .close')
    page.keyboard.press('Control+,')
    page.wait_for_selector('#ui_theme')
    for key,value in dict(font=1,size=2,digits=1,density=0,theme=8,toolbar=1,rows=1).items():
        page.select_option('#ui_'+key,str(value))
    capture('preview')
    page.click('#uiSave')
    page.reload()
    page.wait_for_function('D.demo')
    assert ev("""themeIndex===8 && uiState.font===1 && uiState.size===2 &&
               uiState.digits===1 && uiState.density===0 &&
               document.body.matches('.banded.iconTools') &&
               getComputedStyle(document.body).fontSize==='14px'""")
    capture('workspace')
    ev('qc();reviewGate()')
    page.fill('#gateA','16')
    page.fill('#gateB','19')
    page.fill('#minGate','0.010')
    ev("$('gateA').scrollIntoView()")
    assert ev("document.querySelector('.screening button').offsetHeight<40")
    capture('gate')
    page.click('#checkGate')
    page.wait_for_selector('#gateCsv')
    ev('queryPanel()')
    page.fill('#from1','1020')
    page.fill('#to1','1070')
    capture('filter')
    page.click('button[onclick="filterTraces()"]')
    assert ev('pool.length===51*168')
    ev('interfacePanel()')
    page.click('#uiDefaults')
    page.click('#uiSave')
    assert ev('themeIndex===0 && uiState.size===1')
    for width in [390,1024]:
        page.set_viewport_size(dict(width=width,height=760))
        ev('interfacePanel()')
        page.select_option('#ui_size','4')
        page.select_option('#ui_density','2')
        check('Large setup')
        page.click('#uiSave')
        for panel in ['processPanel()','processPanel(true)','queryPanel()','exportPanel()',
                      'qc();reviewGate()','editPanel()','axesPanel()','themePanel()',
                      'horizonPanel()','workstationPanel()']:
            ev(panel)
            check((width,panel))
        page.click('#lab .close')
    assert not errors,errors
    print('Workstation preview, save, cancel, reset, window controls, QC, filter and responsive layouts passed.')
    browser.close()
