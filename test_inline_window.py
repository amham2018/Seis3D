"""Complete inline groups in an offline annotated NPY survey."""
import csv
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    path=Path(folder)/'Shelf.npy'
    side=path.with_suffix('.npy.json')
    shape=(601,501,48)
    cube=np.lib.format.open_memmap(path,'w+',dtype='f4',shape=shape)
    x,z=np.ogrid[:501,:48]
    for i in range(601):
        t=z-3*np.sin(x/60+i/110)-2*np.cos(i/40)-3*(x>230+i/10)
        cube[i]=np.sin(t*1.15)*np.cos(t*.24)+.32*np.sin(t*.6+x*.025)
    cube[-1,0,4]=np.nan
    cube.flush()
    side.write_text(json.dumps(dict(schema='seis3d.axes.v1',shape=shape,
        inline=[2000,-2],crossline=[100,3],vertical=[150,2.5,'m'])))
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=880))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    wait,ev=page.wait_for_function,page.evaluate
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo')
    page.set_input_files('#file',[path,side])
    wait("D.name==='Shelf.npy'&&!D.preview")
    assert ev('!volume&&D.count===300000')
    page.click('#inlineWindow')
    def enter(selector,value):
        page.fill(selector,str(value))
        page.press(selector,'Enter')

    def check_cursor(il,xl,z,source):
        wait("s=>!D.preview&&volume&&$('linkedReadout').dataset.summary.includes('Source trace '+s+' ·')",arg=source)
        assert ev('[Y[A],X[B],Z,sourceId(trace)]')==[il,xl,z,source]

    for page_id,(start,end) in enumerate([(0,300),(300,601)]):
        if page_id:
            page.click('#status button:text("Next")')
        wait('n=>!D.preview&&volume&&D.offset===n',arg=start*501)
        assert ev('[Y.length,X.length,D.count,verticalValue(4),tab]')==[end-start,501,(end-start)*501,160,0]
        assert ev('[Y[0],Y.at(-1),X[0],X.at(-1)]')==[2000-2*(end-1),2000-2*start,100,1600]
        for i,j in [(start,500),(end-1,0),(start+58,188)]:
            k=ev('([a,b])=>at(b,a)',[end-1-i,j])
            assert ev('k=>sourceId(k)',k)==i*501+j+1
            samples=ev('k=>Array.from(D.values.slice(k*48,k*48+48))',k)
            np.testing.assert_array_equal(np.array(samples,dtype=float),cube[i,j])
        if not page_id:
            assert page.locator('#targetInline').bounding_box()['width']>=80
            enter('#nB',664)
            enter('#nZ',185)
            enter('#targetInline',1402)
            check_cursor(1402,664,14,299*501+189)
            enter('#targetInline',1399)
            assert 'Choose an inline' in page.inner_text('#note')
            enter('#targetInline',1402)
        else:
            check_cursor(1400,664,14,300*501+189)
        if os.getenv('SEIS3D_LOG_DIR'):
            if page_id:
                ev('setTheme(8)')
            page.wait_for_timeout(400)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'cursor{page_id}.png')
        print('Verified inlines',start,end-1,flush=True)
    assert page.is_disabled('#status button:text("Next")')
    page.click('#status button:text("Previous")')
    check_cursor(1402,664,14,299*501+189)
    enter('#nB',100)
    enter('#nZ',160)
    enter('#targetInline',800)
    check_cursor(800,100,4,600*501+1)
    assert 'n/a' in page.inner_text('#linkedReadout')
    enter('#targetInline',2000)
    check_cursor(2000,100,4,1)
    page.click('#inlineWindow')
    wait('!volume&&!D.preview&&D.count===300000')
    page.fill('#firstTrace','150302')
    page.click('#status button:text("Go")')
    wait('!D.preview&&D.offset===150301')
    page.click('#inlineWindow')
    wait('volume&&!D.preview&&D.offset===150300')
    # Reverse both horizontal signs and use a time axis on a second import.
    other=path.with_name('Time.npy')
    shutil.copyfile(path,other)
    side=other.with_suffix('.npy.json')
    side.write_text(json.dumps(dict(schema='seis3d.axes.v1',shape=shape,
        inline=[800,2],crossline=[1600,-3],vertical=[-8,2,'ms'])))
    page.set_input_files('#file',[other,side])
    wait("D.name==='Time.npy'&&!D.preview")
    page.click('#inlineWindow')
    wait('volume&&!D.preview&&D.offset===0')
    enter('#nB',1300)
    enter('#nZ',6)
    enter('#targetInline',1402)
    check_cursor(1402,1300,7,301*501+101)
    ev("pickHorizon(trace,7);horizons[0].visible=false;horizonPanel()")
    page.fill('#hName','Base reflector')
    page.get_by_role('button',name='Add',exact=True).click()
    ev("closeLab();pickHorizon(trace,15);pickHorizon(trace+501,16);setTheme(0)")
    state='[D.offset,trace,A,B,Z,active,historyOps.length,horizons.map(h=>Object.entries(h.values))]'
    before=ev(state)
    page.click('#inlineWindow')
    assert ev("document.activeElement.id==='stayWindow'")
    page.click('#stayWindow')
    assert ev(state)==before
    enter('#targetInline',1398)
    page.wait_for_selector('#stayWindow')
    page.keyboard.press('Escape')
    assert ev(state)==before
    page.click('#status button:text("Previous")')
    assert page.locator('.pickLedger>div').count()==2
    def screenshot(i):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.wait_for_timeout(250)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'picks413{i}.png')
    screenshot(0)
    with page.expect_download() as dl:
        page.click('#exportWindowPicks')
    saved=Path(folder)/'horizons.csv'
    dl.value.save_as(saved)
    with saved.open() as f:
        rows=list(csv.reader(f))[1:]
    assert rows==[['Horizon 1','150902','1402','1300','7','6'],
                  ['Base reflector','150902','1402','1300','15','22'],
                  ['Base reflector','151403','1404','1300','16','24']],rows
    assert ev('lab.open') and ev(state)==before
    ev('setTheme(8)')
    screenshot(1)
    page.click('#discardWindowPicks')
    check_cursor(1398,1300,7,299*501+101)
    assert ev('verticalValue(Z)===6&&horizons.length===1&&!picks.length')
    enter('#targetInline',1402)
    check_cursor(1402,1300,7,301*501+101)
    ev('horizonPanel()')
    page.set_input_files('#hFile',saved)
    wait('horizons.length===2&&picks[trace]===7')
    assert ev(state)[-1]==before[-1]
    print('Window cancellation, discard and CSV restoration passed.')
    assert not errors,errors
    browser.close()
