"""Desktop menus, pointer hit testing and remembered dock in the synthetic survey."""
from pathlib import Path
import os
import shutil
import sys

from playwright.sync_api import sync_playwright


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    t = browser.new_page(viewport=dict(width=1320, height=825))
    errors = []
    t.on('pageerror',lambda e: errors.append(str(e)))
    t.set_default_timeout(9000)
    ev, key = t.evaluate, t.keyboard.press

    def snap(name):
        if os.environ.get('SEIS3D_LOG_DIR'):
            t.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

    def action(name):
        t.locator('#popup').get_by_text(name, exact=True).click()

    def context():
        t.locator('#view').click(button='right')
        assert t.is_visible('#popup')
        assert ev("$('popup').getBoundingClientRect().bottom<=innerHeight")

    t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    t.wait_for_function('D.demo')
    snap('workspace')
    assert t.locator('#menus button').count()==7
    for b in t.locator('#menus button').all():
        b.click()
        assert t.is_visible('#popup')
        key('Escape')
    key('F10')
    key('ArrowRight')
    key('ArrowDown')
    key('ArrowRight')
    assert t.locator('#popup').get_attribute('aria-label')=='View'
    key('Escape')
    t.click('#menus button:text-is("QC")')
    snap('qcMenu')
    action('Sample gate and planned grid…')
    assert t.is_visible('#gateA')
    key('Escape')
    t.click('#tree button:text-is("Inline")')
    t.wait_for_function('tab===1&&!!probe')
    before = ev('pencil=true; JSON.stringify([trace,Z,A,B,horizons])')
    context()
    assert before == ev('JSON.stringify([trace,Z,A,B,horizons])')
    assert t.is_visible('#cursorMark')
    snap('context')
    caption = t.inner_text('#popup strong')
    assert t.inner_text('#read')==caption
    action('Open trace plot')
    assert t.is_hidden('#cursorMark')
    assert ev('tab===5') and caption.startswith('Trace '+str(ev('sourceId(trace)'))+' ')
    context()
    action('Show in linked sections')
    assert ev("tab===0&&$('mode').selectedIndex===2")
    t.click('#tabs button:text-is("Trace table")')
    row=t.locator('#panel tbody tr').nth(6)
    source=row.locator('td').first.inner_text()
    row.click(button='right')
    snap('rowMenu')
    action('Inspect trace header')
    assert ev("tab===2&&$('tools').firstChild.selectedIndex===2")
    assert str(ev('sourceId(trace)'))==source
    t.locator('#panel').click(button='right')
    action('Trace table')
    t.click('#tabs button:text-is("Map")')
    context()
    saved=t.inner_text('#popup strong')
    action('Trace spectrum…')
    assert t.is_visible('#sp') and saved.startswith('Source trace '+str(ev('sourceId(trace)'))+' ')
    key('Escape')
    t.click('#tabs button:text-is("Map")')
    context()
    action('Grid QC…')
    assert t.is_visible('#computeFold')
    key('Escape')
    t.click('#tree button:text-is("3D volume")')
    t.select_option('#mode',index=0)
    context()
    action('Linked sections')
    key('Shift+F10')
    assert t.is_visible('#popup')
    key('Escape')
    box=t.locator('#splitter').bounding_box()
    t.mouse.move(box['x']+3,box['y']+105)
    t.mouse.down()
    t.mouse.move(324,box['y']+105,steps=4)
    t.mouse.up()
    t.wait_for_function("$('dock').offsetWidth===324")
    t.focus('#splitter')
    key('ArrowRight')
    assert ev("$('dock').offsetWidth===336")
    ev('navigator.serviceWorker.ready.then(()=>true)')
    t.context.set_offline(True)
    t.reload()
    t.wait_for_function('D.demo')
    assert ev("$('dock').offsetWidth===336")
    t.select_option('#mode',index=2)
    snap('expanded')
    key('F9')
    assert not t.is_visible('#dock')
    snap('focus')
    key('F9')
    t.locator('#splitter').dblclick()
    assert ev("$('dock').offsetWidth===264")
    for w in (1600,1280,1080,950,768,390):
        t.set_viewport_size(dict(width=w,height=820))
        assert ev('document.documentElement.scrollWidth<=innerWidth'), w
        t.click('#moreDisplay')
        assert ev("$('popup').getBoundingClientRect().right<=innerWidth")
        key('Escape')
    snap('mobile')
    assert not errors,errors
    print('Menus, linked traces, header identity, QC, layout, offline and responsive checks passed.')
    browser.close()
