"""Offline linked display, grid navigation and independent RMS reference."""
import io
import os
from pathlib import Path
import shutil
import sys

import numpy as np
from playwright.sync_api import sync_playwright


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=900))
    page.set_default_timeout(11000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev=page.evaluate
    page.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/').split('#')[0]+'#nordbank')
    page.wait_for_function('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')

    def shot(name):
        page.mouse.move(1,1)
        page.wait_for_timeout(180)
        assert ev("['dock','inspector','bench'].every(id=>$(id).scrollWidth<=$(id).clientWidth+1)")
        if os.getenv('SEIS3D_LOG_DIR'):
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

    for w,h,t in [(1440,900,0),(1200,760,8),(1440,900,8),(1200,760,0)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({t});setSceneMode(0)')
        suffix=f'440-{w}-{t}'
        shot('scene'+suffix)
        page.focus('#surveyLocator')
        old=ev('B')
        page.keyboard.press('ArrowRight')
        assert ev('B')==old+1
        page.locator('#tree button:text-is("Inline")').click()
        if not ev('trackSection'):
            page.click('#trackTool')
        page.locator('#view').click(position=dict(x=ev('W*.55'),y=ev('L*.43')))
        assert ev('tab===1&&trace===at(B,A)')
        shot('section'+suffix)
        page.click('#rmsSurfaceToggle')
        assert ev("tab===0&&$('mode').selectedIndex===2&&mapGate")
        shot('map'+suffix)
        page.click('#quickRms')
        assert ev('!mapGate')
        ev('A=63;B=90;Z=166;setSceneMode(0)')
    page.set_viewport_size(dict(width=1440,height=900))
    page.click('#quickRms')
    page.fill('#gateRadius','4')
    page.press('#gateRadius','Tab')
    page.focus('#gateWave')
    page.keyboard.press('Home')
    assert ev('Z===0&&gateRadius===4')
    page.keyboard.press('ArrowRight')
    assert ev('Z===1')
    assert page.inner_text('#gateValid')=='6 / 6'
    for z in [1,150,319]:
        ev('z=>gateLocate(z)',z)
        for i in [0,1,167,168,901,22175]:
            v,r=ev('i=>[Array.from(D.values.slice(G[i]*D.n,(G[i]+1)*D.n)),gateSurface().data[i]]',i)
            ref=np.sqrt(np.mean(np.square(v[max(0,z-4):z+5])))
            np.testing.assert_allclose(r,ref,rtol=1e-6)
    ev("D.values[2]=NaN;G[1]=-1;gateLocate(0)")
    assert ev("gateSurface().data.slice(0,2).every(Number.isNaN)")
    ev('locateBin(0,0)')
    assert page.inner_text('#gateValid')=='4 / 5'
    # Time-independent 2D input must retain sample units and reject volume tools.
    buf=io.BytesIO()
    section=np.array([[1,2,3,4,5,6,7,8],[1,2,-3,4,0,0,0,0]],dtype='f4')
    np.save(buf,section)
    page.set_input_files('#file',dict(name='Line.npy',mimeType='application/octet-stream',buffer=buf.getvalue()))
    page.wait_for_function("D.name==='Line.npy'&&!D.preview&&!volume")
    ev('linkTrace(1);sectionType=3;switchTab(1);gateLocate(0)')
    assert page.is_hidden('#rmsSurfaceToggle') and page.is_hidden('#surveyLocator')
    assert 'samples' in page.inner_text('#traceIntervalText')
    np.testing.assert_allclose(float(page.inner_text('#gateRms')),np.sqrt(30/5),rtol=3e-5)
    assert not errors,errors
    print('Grid and section navigation, RMS at 18 locations, both edges, gap and missing bin passed.')
    browser.close()
