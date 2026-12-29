"""Restore only matching regional data and source identities after offline reload."""
from pathlib import Path
import shutil
import sys
import tempfile
import numpy as np
from playwright.sync_api import sync_playwright


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait, ev = page.wait_for_function, page.evaluate
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    cube = np.arange(601*500*8, dtype='f4').reshape(601,500,8)
    path = Path(folder)/'grid.npy'
    key = 'seis3d.view.v1.1'

    def load():
        np.save(path, cube)
        page.set_input_files('#file', path)
        wait("D.name==='grid.npy'&&!D.preview&&!D.region")
        ev('surveyPanel();indexSource()')
        for field, value in zip(['iy0','iy1','ix0','ix1'],[40,42,15,18]):
            page.fill('#'+field,str(value))
        page.click('#loadRegion')
        wait('D.region&&volume')

    def shelf():
        page.click('#projectList')
        page.focus('#viewShelf summary')
        page.keyboard.press('Enter')

    def close():
        page.keyboard.press('Escape')

    def mismatch():
        before = ev('[tab,A,B,Z,trace,zoom,num("gain")]')
        shelf()
        page.click('#restoreView')
        wait("!$('restoreView').disabled")
        assert 'mismatch' in page.inner_text('#viewStatus'),page.inner_text('#viewStatus')
        assert ev('[tab,A,B,Z,trace,zoom,num("gain")]')==before
        close()

    load()
    ev("""$('mode').selectedIndex=2;A=2;B=3;Z=7;switchTab(0);
          $('palette').selectedIndex=1;$('gain').value=130;$('vert').value=160;
          $('flip').checked=true;paint()""")
    shelf()
    assert ev('k=>localStorage.getItem(k)',key) is None
    page.focus('#saveView')
    page.keyboard.press('Enter')
    wait("!$('saveView').disabled")
    saved = ev('k=>JSON.parse(localStorage.getItem(k))',key)
    assert saved and saved['source']==42*500+19, page.inner_text('#viewStatus')
    assert not {'headers','values','text'}.intersection(saved)
    close()
    page.reload()
    wait('D.demo')
    mismatch()
    cube[40,15,0] += 1
    load()
    mismatch()
    cube[40,15,0] -= 1
    page.reload()
    wait('D.demo')
    load()
    for change, undo in [('D.dt=4','D.dt=0'),('G[11]=-1','G[11]=11'),
                         ('Y[1]=41.5','Y[1]=41')]:
        ev(change)
        mismatch()
        ev(undo)
    ev("([k,v])=>localStorage.setItem(k,JSON.stringify(v))",[key,{**saved,'sample':6}])
    mismatch()
    ev("([k,v])=>localStorage.setItem(k,JSON.stringify(v))",[key,saved])
    ev("switchTab(4)")
    shelf()
    page.focus('#restoreView')
    page.keyboard.press('Enter')
    wait('!lab.open')
    assert ev("[tab,A,B,Z,sourceId(trace),$('mode').selectedIndex,$('palette').selectedIndex,num('gain'),num('vert'),$('flip').checked]")==[0,2,3,7,21019,2,1,130,160,True]
    assert ev('amp(trace,Z)')==cube[42,18,7]
    ev("$('mode').selectedIndex=0;switchTab(0);yaw=1.25;pitch=.3;zoom=2;dx=14;dy=-12")
    shelf()
    page.select_option('#viewSlot','2')
    page.click('#saveView')
    wait("!$('restoreView').disabled")
    close()
    ev('reset()')
    page.set_viewport_size(dict(width=390,height=844))
    shelf()
    assert ev('lab.scrollWidth<=lab.clientWidth+1')
    page.select_option('#viewSlot','2')
    page.click('#restoreView')
    wait('!lab.open')
    assert ev('[yaw,pitch,zoom,dx,dy]')==[1.25,.3,2,14,-12]
    # Top end of the restored IL/XL intersection, sample 0 of 8.
    w,h = ev('[W,L]')
    size = min(.56*w,.68*h)*2
    x,y,z = .375, .83/3, -.4375*.77*1.6
    px = w/2+14+size*(x*np.cos(1.25)-y*np.sin(1.25))
    py = h/2-12+size*((x*np.sin(1.25)+y*np.cos(1.25))*np.sin(.3)+z*np.cos(.3))
    page.locator('#view').click(position=dict(x=round(px),y=round(py)))
    assert ev('[sourceId(trace),Z,amp(trace,Z)]')==[21019,0,cube[42,18,0]]
    assert ev('[yaw,pitch,zoom,dx,dy]')==[1.25,.3,2,14,-12]
    ev("k=>localStorage.setItem(k,'{bad')",key)
    shelf()
    assert page.is_disabled('#restoreView')
    page.click('#removeView')
    assert ev('k=>localStorage.getItem(k)',key) is None
    assert not errors,errors
    browser.close()
    print('Offline regional view, data mismatch, cursor, camera, mobile and storage checks passed.')
