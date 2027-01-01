"""Pelican Delta geometry, basic wavelet response, demo navigation and offline replay."""
import math
import os
from pathlib import Path
import shutil
import sys

from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8173/'
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport=dict(width=1440, height=900))
    page.set_default_timeout(25000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    ev, wait = page.evaluate, page.wait_for_function

    def capture(name):
        page.mouse.move(0, 0)
        ev('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
        assert ev("['dock','inspector','bench'].every(id=>$(id).scrollWidth<=$(id).clientWidth+1)")
        if os.getenv('SEIS3D_LOG_DIR'):
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

    page.goto(url)
    wait('D.demo')
    assert ev("D.delta && volume && !shots.length && !timingIssue && !processed")
    assert ev('[D.count,D.n,D.dt,D.values.length,X[0],X.at(-1),Y[0],Y.at(-1)]') == [
        77361,576,4,44559936,2000,2320,1000,1240]
    assert ev('[A,B,Z]') == [94,107,130]
    assert ev("D.values.every(Number.isFinite)")
    for x,y in [(0,0),(320,240),(107,116),(107,94),(140,132)]:
        assert ev("""([x,y])=>{
          const j=at(x,y)
          return [j,sourceId(j),raw(j,71,2),val(j,18),val(j,19),val(j,16),val(j,17)]
        }""",[x,y]) == [321*y+x,321*y+x+1,-10,37.5*x,37.5*y,576,4000]
    # Independently sampled SeisModel seabed at IL 1116, XL 2000.
    # Check the direct normal-incidence event before interference from beds below.
    assert ev('raw(at(0,116),61)') == 95
    for z in range(28,33):
        t = z*.004 - 2*95/1500
        a = (math.pi*34*t)**2
        expected = .135*(1-2*a)*math.exp(-a)
        observed = ev('z=>amp(at(0,116),z)',z)
        assert abs(observed-expected)<.017, (z,expected,observed)
    assert ev('amp(at(107,94),130)') < -.09
    key = ev('Array.from(D.values.slice(30281*576,30282*576))')
    capture('channel')
    for k,(y,x,z) in enumerate([(116,107,266),(132,140,301),(76,217,463)],1):
        if k==1:
            page.set_viewport_size(dict(width=1200,height=760))
            ev('setTheme(8)')
        if k==2:
            ev('setTheme(0)')
        if k==3:
            page.set_viewport_size(dict(width=1440,height=900))
            ev('setTheme(8)')
        page.select_option('#deltaTarget',index=k)
        page.click('#deltaGo')
        assert ev('[A,B,Z,trace,volume,isReview()]') == [y,x,z,321*y+x,True,True]
        capture(['','fault','lens','rollover'][k])
        if k==1:
            page.locator('#tree button:text-is("Inline")').click()
            capture('inline')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.delta')
    assert ev('Array.from(D.values.slice(30281*576,30282*576))') == key
    page.locator('#menus button:text-is("File")').click()
    page.locator('#popup button:has-text("Demo surveys")').click()
    page.check('#rememberDemo')
    capture('choices')
    page.click('#loadCompact')
    assert ev('D.demo && !D.delta && D.count===22176 && $("deltaGuide").hidden')
    page.reload()
    wait('D.demo')
    assert ev('D.count===22176')
    ev('demoChoices()')
    page.click('#loadDelta')
    page.keyboard.press('w')
    assert ev('tab===0 && $("deltaBuild").open')
    page.keyboard.press('Escape')
    wait('!$("deltaBuild").open')
    assert ev('!$("deltaBuild").open && D.count===22176')
    assert not errors, errors
    browser.close()
    print('Pelican Delta grid, wavelet, guided targets, offline repeat, compact startup and cancellation passed.')
