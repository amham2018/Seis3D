"""Check offline survey review picks, saved settings and processing shortcuts."""
import math
import os
from pathlib import Path
import shutil
import sys

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport=dict(width=1440, height=900))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    ev, wait = page.evaluate, page.wait_for_function
    page.set_default_timeout(10000)
    page.goto((sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8173/').split('#')[0]+'#nordbank')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo && reviewTiles.length===4')
    view = page.locator('#view')

    def shot(name):
        page.mouse.move(0, 0)
        ev('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
        assert not errors, errors
        assert ev("""()=>{const bar=document.querySelector('article .bar')
            return bar.scrollWidth<=bar.clientWidth+1 && document.body.scrollWidth<=innerWidth}"""), name
        if os.getenv('SEIS3D_LOG_DIR'):
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

    def layout():
        return ev('reviewTiles.map(t=>t.k)')

    def tile(k):
        return ev('k=>{const {x,y,w,h}=reviewTiles.find(t=>t.k===k);return [x,y,w,h]}', k)

    def pick(k, i, j):
        x, y, w, h = tile(k)
        nx, ny = [(168,320),(132,320),(168,132)][k]
        view.click(position=dict(x=round(x+46+(w-64)*(i+.5)/nx),
                                 y=round(y+52+(h-64)*(j+.5)/ny)))

    assert layout()==[3,0,2,1]
    shot('desk-dark')
    pick(0, 96, 140)
    assert ev('[B,Z]')==[96,140]
    pick(1, 57, 171)
    assert ev('[B,A,Z]')==[96,57,171]
    pick(2, 74, 61)
    assert ev('[B,A,Z,trace===at(B,A)]')==[74,61,171,True]
    assert 'Sample 171' in page.inner_text('#linkedReadout')
    page.mouse.wheel(0, 110)
    wait('Z===172')
    x,y,w,h = tile(0)
    view.click(position=dict(x=x+36,y=y+12))
    assert ev('tab===1 && sectionType===0 && A===61')
    page.click('#tabs button:first-child')
    page.focus('#stage')
    page.keyboard.press('F6')
    assert layout()==[3,0,1]
    box = view.bounding_box()
    px,py = box['x']+ev('reviewSplit.x'),box['y']+box['height']*.43
    page.mouse.move(px, py)
    page.mouse.down()
    page.mouse.move(px+box['width']*.08, py)
    page.mouse.up()
    assert ev('review.split')==58
    page.set_viewport_size(dict(width=1200,height=760))
    ev('setTheme(8)')
    shot('desk-light')
    page.click('#reviewOptions')
    page.select_option('#reviewInk','1')
    page.select_option('#reviewGrid','0')
    page.select_option('#reviewPlane','1')
    page.click('#reviewCameras button:last-child')
    shot('options-light')
    page.fill('#reviewRatio','90')
    page.click('#reviewApply')
    assert '35' in page.inner_text('#warning')
    page.fill('#reviewRatio','54')
    page.click('#reviewApply')
    assert ev('[review.split,review.ink,review.grid,pitch]')==[54,1,0,1.52]
    assert layout()==[3,1,0]
    # Locate a point on the horizontal plane under the near-vertical camera.
    x,y,w,h=tile(3)
    extent=min(.56*w,.68*(h-29))
    u=x+w/2+extent*(30.5/168-.5)
    v=y+29+(h-29)/2+extent*(.83*(98.5/132-.5)*math.sin(1.52)
                              +.77*(172.5/320-.5)*math.cos(1.52))
    view.click(position=dict(x=round(u),y=round(v)))
    assert ev('[B,A,Z]')==[30,98,172]
    ev('B=74;A=61;switchTab(0,true)')
    page.click('#reviewLayouts button:nth-child(3)')
    assert layout()==[1,0]
    ev('setTheme(0)')
    shot('stack-dark')
    baseline=ev('[style,fillBoost,wiggleSpace]')
    page.select_option('#planeRender','4')
    shot('fill-dark')
    page.select_option('#planeRender','1')
    # Wiggle-only selection snaps to the nearest displayed trace center.
    x,y,w,h=tile(1)
    step=ev('Math.ceil(Y.length*12/(reviewTiles[0].w-64))')
    pick(1, 11*step+1, 88)
    assert ev('A')==11*step
    page.select_option('#planeRender','2')
    pick(1, 11*step+1, 88)
    assert ev('A')==11*step+1
    assert ev('[style,fillBoost,wiggleSpace]')==baseline
    page.select_option('#planeRender','0')
    page.click('#browseTools')
    assert page.locator('.toolRow:visible').count()==20
    for i in [16,17,18,19]:
        page.click(f'[data-pin="{i}"]')
    page.fill('#toolQuery','gain control')
    assert page.locator('.toolRow:visible').count()==1
    page.press('#toolQuery','Enter')
    assert ev("num('attr')===16")
    page.keyboard.press('Escape')
    page.reload()
    wait('D.demo && reviewTiles.length===2')
    assert layout()==[1,0] and ev('review.split')==54
    page.click('#browseTools')
    page.click('#toolPins')
    assert page.locator('.toolRow:visible').count()==4
    page.click('#reviewLayouts button:last-child')
    assert layout()==[1,2]
    ev('setTheme(8)')
    shot('pins-light')
    page.set_viewport_size(dict(width=1440,height=900))
    page.click('#reviewLayouts button:first-child')
    shot('daylight')
    page.select_option('#planeRender','3')
    shot('black-light')
    ev('viewManager()')
    page.click('#saveView')
    wait("!$('restoreView').disabled")
    page.keyboard.press('Escape')
    page.select_option('#planeRender','0')
    page.click('#reviewLayouts button:nth-child(3)')
    ev('viewManager()')
    page.click('#restoreView')
    wait('!lab.open')
    assert ev('[review.layout,review.render,review.plane]')==[0,3,1]
    page.select_option('#planeRender','0')
    page.click('#toolPins')
    page.fill('#toolQuery','discontinuity')
    ev('setTheme(0)')
    shot('tools-dark')
    page.click('[data-open="18"]')
    assert ev("num('attr')===18 && !processed")
    page.keyboard.press('Escape')
    page.click('#browseViews')
    page.click('#reviewOptions')
    page.select_option('#reviewStart','0')
    page.click('#reviewApply')
    page.reload()
    wait('D.demo')
    assert ev("$('mode').selectedIndex===0")
    page.click('.sceneModes [aria-label=Review]')
    assert layout()==[3,1,2,0]
    page.set_viewport_size(dict(width=390,height=815))
    wait('W<490 && reviewTiles.length===2')
    assert layout()==[1,0]
    assert not errors, errors
    browser.close()
    print('Offline review picks, pane resizing, four layouts, startup, pins and method selection passed.')
