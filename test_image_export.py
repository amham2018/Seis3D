"""Offline PNG preview, redraw dimensions, optional key and allocation guard."""
import struct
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
    page.set_default_timeout(10000)
    def export(scale,key,theme,width,height):
        page.set_viewport_size(dict(width=width,height=height))
        ev(f'setTheme({theme});switchTab(1);setStyle(0)')
        page.wait_for_timeout(250)
        original=ev('[cv.width,cv.height]')
        page.click('#camera button[onclick="snapshot()"]')
        assert page.is_disabled('#imageKey')==not_processed
        page.select_option('#imageScale',str(scale))
        if key:
            page.check('#imageKey')
        w,h=ev('[W,L]')
        size=(w*scale,(h+78*key)*scale) if scale else tuple(original)
        assert page.inner_text('#imageSize')==' × '.join(map(str,size))
        assert page.inner_text('#imageBuffer')==f'{size[0]*size[1]/262144:.1f} MiB'
        assert ev("document.querySelector('.windowBody').scrollWidth<=document.querySelector('.windowBody').clientWidth")
        assert ev("Math.abs(imagePreview.width/imagePreview.height-"+str(size[0]/size[1])+")<.01")
        shot(f'export431-{width}-{theme}')
        with page.expect_download() as saved:
            page.click('#writeImage')
        header=saved.value.path().read_bytes()[:24]
        assert header.startswith(b'\x89PNG') and struct.unpack('>II',header[16:])==size
        assert ev('[cv.width,cv.height,exportScale,lab.open]')==original+[0,False]
        print('PNG',size,'key',key,flush=True)

    not_processed=True
    export(0,False,8,1200,760)
    export(1,False,0,1440,880)
    ev('processPanel(true,18);applyProcess()')
    page.wait_for_function('!!processed')
    not_processed=False
    export(2,True,8,1440,880)
    export(3,True,0,1200,760)
    page.set_viewport_size(dict(width=2480,height=1440))
    ev('switchTab(1);axesPanel()')
    page.click('button[onclick="imagePanel()"]')
    page.select_option('#imageScale','4')
    assert page.is_disabled('#writeImage') and '32 MP' in page.inner_text('#warning')
    page.select_option('#imageScale','1')
    assert page.is_enabled('#writeImage') and not page.inner_text('#warning')
    page.keyboard.press('Escape')
    assert not errors,errors
    browser.close()
