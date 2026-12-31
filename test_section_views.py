"""Offline section restoration, display identity and mismatch protection."""
import io
import json
import os
from pathlib import Path
import shutil
import sys

import numpy as np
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
    y,x,t=np.ogrid[:21,:40,:64]
    delay=t-4*np.sin(x/6)-2*np.cos(y/4)-6*(x>20+y//4)
    cube=(np.sin(.42*delay)+.56*np.sin(.23*delay+.04*y)+.4*np.cos(.67*delay+.1*x)).astype("f4")
    def load():
        buf=io.BytesIO()
        np.save(buf,cube)
        page.set_input_files('#file',dict(name='Shelf.npy',mimeType='application/octet-stream',buffer=buf.getvalue()))
        page.wait_for_function("D.name==='Shelf.npy'&&volume&&!D.preview")
    def manager(i):
        page.click('#menus button:text-is("Window")')
        page.click('#popup button:text-is("Saved survey views…")')
        page.locator('#viewRows button').nth(i).click()

    load()
    for i,kind in enumerate([0,1,4]):
        ev(f"""A=7;B=21;Z={25+i};sectionType={kind};switchTab(1);setStyle(0);
            $('gain').value=135;$('flip').checked=true;clip=.85;zoom=1.5;dx=21;dy=-10;paint()""")
        manager(i)
        page.click('#saveView')
        page.wait_for_function("!$('saveView').disabled")
        assert 'Saved ·' in page.inner_text('#viewStatus'),page.inner_text('#viewStatus')
        page.keyboard.press('Escape')
    page.reload()
    page.wait_for_function('D.demo')
    load()
    for i,kind in enumerate([0,1,4]):
        ev('switchTab(0)')
        manager(i)
        assert page.locator('#viewRows button[aria-pressed=true]').count()==1
        page.click('#restoreView')
        page.wait_for_function('!lab.open')
        assert ev("[tab,sectionType,style,A,B,Z,zoom,dx,dy,num('gain'),clip,$('flip').checked]")==[
            1,kind,0,7,21,25+i,1.5,21,-10,135,.85,True]
        assert ev('amp(trace,Z)')==cube[7,21,25+i]
    for w,h,theme in [(1440,880,0),(1200,760,8),(1200,760,0),(1440,880,8)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme})')
        manager(1 if theme else 2)
        assert ev('lab.scrollWidth<=lab.clientWidth+1')
        if theme:
            page.click("#restoreView")
            page.wait_for_function("!lab.open")
        page.wait_for_timeout(180)
        shot(f'section435-{w}-{theme}')
        page.keyboard.press('Escape')
    ev("sectionType=0;switchTab(1);setStyle(1)")
    manager(1)
    assert page.is_disabled('#saveView')
    page.keyboard.press('Escape')
    ev('D.values[0]+=1;switchTab(0)')
    manager(1)
    page.click('#restoreView')
    page.wait_for_function("!$('restoreView').disabled")
    assert 'mismatch' in page.inner_text('#viewStatus') and ev('tab===0')
    assert not errors,errors
    print('All three section types restored after reload. Changed samples and wiggle saves rejected.')
    browser.close()
