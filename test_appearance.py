"""Exercise theme, palette and wiggle controls on the browser demo."""
from playwright.sync_api import sync_playwright
import sys, shutil
from pathlib import Path

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
    t=browser.new_page(viewport={'width':1366,'height':840})
    errors=[]
    t.on('pageerror',lambda e:errors.append(e.stack))
    t.set_default_timeout(9000)
    t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    ev=t.evaluate
    def snap(name):
        if len(sys.argv)>2:
            t.screenshot(path=str(Path(sys.argv[2])/f'{name}.png'))
    t.wait_for_function('D.demo')
    snap('init')
    t.click('#themeToggle')
    assert t.locator('.themes button').count()==14
    snap('themes')
    t.locator('.themes button').nth(8).click()
    t.click('#lab .close')
    t.click('#quickWig')
    assert ev('tab===1&&style===5')
    snap('wig')
    t.click('#colorKey')
    assert t.locator('.palettes button').count()==22
    snap('colors')
    t.locator('.palettes button').nth(8).click()
    t.check('#bases')
    t.select_option('#fillInk','redblue')
    t.locator('#spacing').press('ArrowRight')
    assert ev('wiggleSpace===13')
    for i in range(8):
        t.select_option('#renderStyle',str(i))
        assert ev('style')==i
        assert t.is_visible('#wigControls')==(i!=0)
    snap('ink')
    t.locator('#tools select').first.select_option('2')
    t.select_option('#renderStyle','6')
    t.select_option('#palette','10')
    snap('shot')
    t.click('#quickWig')
    assert ev('style===0')
    t.keyboard.press('w')
    assert ev('style===6')
    ev('switchTab(4)')
    t.click('#colorKey')
    t.locator('.palettes button').nth(16).click()
    assert ev("mapPalette===16&&$('palette').selectedIndex===10")
    t.reload()
    t.wait_for_function('D.demo')
    assert ev('themeIndex===8&&style===6&&mapPalette===16&&wiggleSpace===13&&baseLines&&fillColor==="redblue"')
    t.click('#colorKey')
    t.locator('#stop0').fill('#334455')
    t.get_by_text('Use custom',exact=True).click()
    assert ev("ramps.at(-1)[0]==='#334455'&&$('palette').selectedIndex===21")
    t.select_option('#mode',index=3)
    assert ev('!!gpu')
    t.select_option('#mode',index=0)
    for w in [1080,980,768,390]:
        t.set_viewport_size({'width':w,'height':820})
        snap('width'+str(w))
        assert ev('document.documentElement.scrollWidth')<=w,w
    assert not errors,errors
    print('Wiggle modes, palette separation, persistence, GPU and responsive widths passed')
    browser.close()
