"""Measure toolbar reachability after layout, scale, theme and window changes."""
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
            t.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(label+'422.png'))
    t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    t.wait_for_function('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    t.context.set_offline(True)
    for w in (1024,1200,1366,1440,1920,390):
        t.set_viewport_size(dict(width=w,height=740))
        for layout in (0,1,2,3):
            ev("""k=>{setTheme(k%2?8:0);applyInterface({...uiState,size:4,layout:k})}""",layout)
            ev('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))')
            delta=ev('[bench.scrollWidth-bench.clientWidth,bench.scrollHeight-bench.clientHeight]')
            assert max(delta)<=1,(w,layout,delta)
            assert ev("""()=>{const r=bench.getBoundingClientRect()
                return [...bench.querySelectorAll('button:not([hidden])')].every(b=>{
                  const q=b.getBoundingClientRect()
                  return q.left>=r.left&&q.top>=r.top&&q.right<=r.right+1&&q.bottom<=r.bottom+1
                })}""")
    for w,h,k,theme,label in [(1440,880,0,0,'desktop'),(1200,760,3,8,'ribbon'),
                              (1440,880,1,8,'day'),(1024,700,2,0,'rail')]:
        t.set_viewport_size(dict(width=w,height=h))
        ev("""([layout,theme])=>{setTheme(theme);applyInterface({...uiState,size:2,layout})}""",[k,theme])
        t.focus('#moreTools')
        t.keyboard.press('ArrowDown')
        t.wait_for_selector('#popup[aria-label="More commands"]')
        assert ev("""()=>JSON.stringify([...bench.querySelectorAll('.grid button[hidden]')].map(b=>b.textContent))
          ===JSON.stringify([...popup.querySelectorAll('button')].map(b=>b.textContent))""")
        assert ev("popup.querySelectorAll('.glyph').length===popup.querySelectorAll('button').length")
        shot(label)
        t.keyboard.press('Escape')
        assert ev("document.activeElement===moreTools&&popup.hidden")
    t.click('#moreTools')
    t.click('#moreTools')
    assert ev('popup.hidden')
    t.click('#moreTools')
    t.click('#popup button:has-text("ML overlay")')
    t.wait_for_selector('#lab[open]')
    t.keyboard.press('Escape')
    t.set_viewport_size(dict(width=1920,height=960))
    ev('applyInterface({...uiState,layout:0,size:0})')
    t.wait_for_selector('#moreTools',state='hidden')
    assert not errors,errors
    print('Toolbar fit, menu parity, keyboard return and command execution passed.')
    browser.close()
