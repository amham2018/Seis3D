"""Offline fault sticks, exact bin identity and restore across reloads."""
import json
import os
from pathlib import Path
import shutil
import struct
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def grid():
    # Reverse trace order. The event jumps 12 samples across a vertical break.
    data = bytearray(b'C01 SYNTHETIC FAULT'.ljust(3200)+bytes(400))
    for pos, value in [(3217,2000),(3221,128),(3225,5),(3229,4),(3501,256),(3503,1)]:
        struct.pack_into('>H', data, pos-1, value)
    for i in reversed(range(12*32)):
        y,x = divmod(i,32)
        h = bytearray(240)
        struct.pack_into('>h', h, 108, 100)
        struct.pack_into('>HH', h, 114, 128, 2000)
        struct.pack_into('>ii', h, 188, 800+y*2, 1100+x*5)
        u = ((np.arange(128)-50-12*(x>=16))*.21)**2
        data.extend(h+((1-2*u)*np.exp(-u)).astype('>f4').tobytes())
    return bytes(data)


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('chromium'))
        page = browser.new_page(viewport=dict(width=1440,height=900))
        page.set_default_timeout(18000)
        ev,wait = page.evaluate,page.wait_for_function
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(sys.argv[1].split('#')[0]+'#delta')
        wait('D.delta&&volume',timeout=35000)
        ev('navigator.serviceWorker.ready.then(()=>true)')
        page.context.set_offline(True)

        def editor():
            page.click('#menus button:text-is("Interpret")')
            page.click('#popup button:has-text("Fault sticks")')
            page.wait_for_selector('#fsCanvas')

        def snap(name):
            page.mouse.move(1,1)
            if os.getenv('SEIS3D_LOG_DIR'):
                page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))
            if ev('lab.open'):
                assert ev('fsDesk.scrollWidth<=fsDesk.clientWidth+1 && fsFrame.scrollWidth<=fsFrame.clientWidth+1')

        def add(u,z,button='Add'):
            page.fill('#fsU',str(u))
            page.fill('#fsZ',str(z))
            page.click('#fs'+button)

        def save():
            with page.expect_download() as dl:
                page.click('#fsSave')
            return json.loads(dl.value.path().read_text())

        def upload(bundle):
            page.set_input_files('#fsFile',dict(name='faults.json',mimeType='application/json',
                                                  buffer=json.dumps(bundle).encode()))
            wait('!fsRead.disabled')
            return page.inner_text('#fsStatus')

        page.select_option('#deltaTarget',index=1)
        page.click('#deltaGo')
        editor()
        snap('empty')
        for x,z in [(2098,170),(2101,203),(2107,266),(2113,327),(2120,385),(2129,461)]:
            add(x,z)
        page.fill('#fsTitle','Growth fault A')
        page.click('#fsRename')
        page.locator('#fsRows button').nth(2).click()
        snap('delta')
        page.click('#fsReview')
        assert ev('[A,B,Z,trace,isReview()]')==[116,107,266,116*321+107,True]
        snap('review')
        editor()
        assert page.input_value('#fsZ')=='266'
        page.click('#fsNext')
        for x,z in [(2099,170),(2108,266),(2120,385),(2129,461)]:
            add(x,z)
        page.fill('#fsTitle','Growth fault B')
        page.click('#fsRename')
        delta=save()
        assert len(delta['sticks'])==2
        for w,h,theme in [(1440,900,8),(1200,760,0),(1200,760,8)]:
            page.set_viewport_size(dict(width=w,height=h))
            ev(f'setTheme({theme})')
            snap(f'pick-{w}-{theme}')
        assert 'Verified 2 sticks' in upload(delta)
        snap('verified')
        page.click('#fsVerify')
        page.click('#fsUndo')
        page.click('#fsTrace')
        assert ev('[A,B,Z,trace,tab]')==[117,129,461,117*321+129,5]
        print('Delta inline navigation and linked trace passed',flush=True)

        def load(blob):
            ev('window.oldGrid=G;true')
            page.set_input_files('#file',dict(name='Relay.sgy',mimeType='application/octet-stream',buffer=blob))
            page.click('#skipSegy')
            wait("D.name==='Relay.sgy'&&G!==window.oldGrid&&volume&&!D.preview")
            editor()

        load(grid())
        page.fill('#fsLine','808')
        page.click('#fsGo')
        box=page.locator('#fsCanvas').bounding_box()
        # Pick the peak on the upthrown side of the discontinuity.
        page.mouse.click(box['x']+68+(box['width']-94)*15.5/32,box['y']+50+(box['height']-81)*50.5/128)
        assert page.input_value('#fsU')=='1175' and page.input_value('#fsZ')=='50'
        add(1175,58)
        add(1180,62)
        add(1185,63,'Update')
        page.click('#fsUndo')
        add(1180,62)
        assert 'already exists' in page.inner_text('#fsStatus')
        page.select_option('#fsDir',index=1)
        page.fill('#fsLine','1180')
        page.click('#fsGo')
        add(806,48)
        add(810,76)
        backup=save()
        assert backup['unit']=='Time (ms)' and len(backup['sticks'])==2
        assert ev('[15,16].map(x=>D.values[at(x,4)*128+(x===15?50:62)])')==[1,1]
        for stick,expected in zip(backup['sticks'],[[(15,4,50),(15,4,58),(16,4,62)],[(16,3,48),(16,5,76)]]):
            assert stick['points']==[dict(x=x,y=y,z=z,il=800+y*2,xl=1100+x*5,
                                          trace=384-y*32-x,vertical=100+z*2) for x,y,z in expected]
        assert ev("faultCuts(faultSets.get(G).sticks[1].points,'y',4).marks")==[dict(x=16,y=4,z=62)]
        page.keyboard.press('Escape')
        page.goto(sys.argv[1].split('#')[0]+'#nordbank')
        page.reload()
        wait('D.demo')
        load(grid())
        assert 'Verified 2 sticks' in upload(backup)
        assert ev('!faultSets.get(G).sticks.length')
        page.click('#fsVerify')
        assert save()==backup
        page.click('#fsDelete')
        page.click('#fsUndo')
        assert save()==backup
        backup['sticks'][0]['name']='Changed'
        assert 'mismatch' in upload(backup)
        assert page.is_hidden('#fsVerify')
        backup['sticks'][0]['name']='Stick 1'
        page.keyboard.press('Escape')
        changed=bytearray(grid())
        changed[3600+240+62*4+1]^=1
        load(bytes(changed))
        assert 'mismatch' in upload(backup)
        assert not errors,errors
        print('Ordered vertices, native time, reversed trace IDs, plane crossing, offline replay and mismatches passed',flush=True)
        browser.close()


if __name__=='__main__':
    run()
