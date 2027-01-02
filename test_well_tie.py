"""Check vertical well modeling, delay, polarity and survey navigation offline."""
import json
import os
from pathlib import Path
import shutil
import struct
import sys

import numpy as np
from playwright.sync_api import sync_playwright


CSV = """TVD_m,Vp_m_s,Rho_g_cc
150,2000,2.1
210.5,2500,2.2
308,2300,2.0
400,3000,2.4
495,2600,2.2
573,3100,2.4
682,2800,2.3
"""


def reference():
    # Independent event times in ms, including a half-sample first arrival.
    times = np.array([300.5, 378.5, 458.5, 458.5+190/3, 518.5+190/3, 518.5+190/3+2180/31])
    impedance = np.array([4.2, 5.5, 4.6, 7.2, 5.72, 7.44, 6.44])
    rc = np.diff(impedance)/(impedance[1:]+impedance[:-1])
    t = 100+2*np.arange(384)
    phase = (np.pi*.025*(t[:, None]-times-12))**2
    return times, rc, -((1-2*phase)*np.exp(-phase)) @ rc


def survey(values):
    buf = bytearray(b'C01 VERTICAL WELL TEST'.ljust(3200)+bytes(400))
    for pos, value in [(3217,2000),(3221,len(values)),(3225,5),(3229,4),(3501,256),(3503,1)]:
        struct.pack_into('>H', buf, pos-1, value)
    for i in range(256):
        h = bytearray(240)
        struct.pack_into('>h', h, 108, 100)
        struct.pack_into('>HH', h, 114, len(values), 2000)
        struct.pack_into('>ii', h, 188, 300+i//16, 600+i%16)
        buf.extend(h+(values if i==120 else values*.6).astype('>f4').tobytes())
    return bytes(buf)


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('chromium'))
        page = browser.new_page(viewport=dict(width=1440,height=900))
        page.set_default_timeout(15000)
        ev, wait = page.evaluate, page.wait_for_function
        errors = []
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(sys.argv[1].split('#')[0]+'#delta')
        wait('D.delta&&volume',timeout=35000)
        ev('navigator.serviceWorker.ready.then(()=>true)')
        page.context.set_offline(True)

        def open_panel():
            page.click('#menus button:text-is("Interpret")')
            page.click('#popup button:has-text("Synthetic well tie")')
            page.wait_for_selector('#wtCanvas')

        def snap(name,theme,width):
            page.set_viewport_size(dict(width=width,height=900 if width==1440 else 760))
            ev(f'setTheme({theme})')
            page.mouse.move(1,1)
            if os.getenv('SEIS3D_LOG_DIR'):
                page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))
            print(name, page.inner_text('#wtStats'),ev('[wtDesk.scrollWidth,wtDesk.clientWidth,wtFrame.scrollWidth,wtFrame.clientWidth,wtCanvas.clientHeight,wtStatus.getBoundingClientRect().bottom]'),flush=True)
            assert ev('wtDesk.scrollWidth<=wtDesk.clientWidth+1&&wtFrame.scrollWidth<=wtFrame.clientWidth+1')

        def save():
            with page.expect_download() as dl:
                page.click('#wtSave')
            return json.loads(dl.value.path().read_text())

        page.select_option('#deltaTarget',index=2)
        page.click('#deltaGo')
        open_panel()
        page.fill('#wtPick','1204')
        page.press('#wtPick','Enter')
        page.press('#wtPick','Tab')
        snap('sand',0,1440)
        delta = save()
        assert delta['inline']==1132 and delta['crossline']==2140 and delta['selected']==301
        assert abs(delta['layers'][2]['twt']-1204.545455)<1e-5
        page.click('#wtNext')
        neighbor=save()
        assert neighbor['crossline']==2141 and neighbor['selected']==301 and neighbor['settings']==delta['settings']
        snap('neighbor',8,1200)
        page.click('#wtPrev')
        assert save()==delta
        page.click('#wtLocate')
        assert ev('[A,B,Z,trace,isReview()]')==[132,140,301,132*321+140,True]
        open_panel()
        assert save()==delta
        snap('light',8,1200)
        page.keyboard.press('Escape')

        times,rc,signal = reference()
        page.set_input_files('#file',dict(name='Vertical.sgy',mimeType='application/octet-stream',buffer=survey(signal)))
        page.click('#skipSegy')
        wait("D.name==='Vertical.sgy'&&volume&&!D.preview")
        ev('linkTrace(120)')
        open_panel()
        page.set_input_files('#wtFile',dict(name='Vertical.csv',mimeType='text/csv',buffer=CSV.encode()))
        wait('wtData.value.includes("210.5")')
        for key,value in dict(Datum=240,First=220,Last=740,Hz=25,Radius=40).items():
            page.fill('#wt'+key,str(value))
        page.click('#wtRun')
        snap('negative',0,1200)
        unshifted = save()
        np.testing.assert_allclose([row['twt'] for row in unshifted['layers'][1:]],times,rtol=0,atol=1e-10)
        np.testing.assert_allclose([row['rc'] for row in unshifted['layers'][1:]],rc,rtol=0,atol=1e-12)
        assert unshifted['sourceTrace']==121 and unshifted['peak']['ms']==12
        assert unshifted['peak']['score'] < -.999999999
        for row in unshifted['lags']:
            k = row['k']
            expected = np.corrcoef(signal[60:321],-signal[66-k:327-k])[0,1]
            assert abs(row['score']-expected)<1e-7
        box=page.locator('#wtCanvas').bounding_box()
        page.mouse.click(box['x']+70+(box['width']-90)*.4,box['y']+box['height']-65)
        assert page.input_value('#wtLag')=='-4'
        page.click('#wtBest')
        page.check('#wtReverse')
        page.fill('#wtPick','470')
        page.press('#wtPick','Tab')
        snap('aligned',8,1440)
        tied = save()
        assert tied['appliedR']>.999999999 and tied['reverse'] and tied['shiftMs']==12
        np.testing.assert_allclose(tied['synthetic'],signal[60:321],rtol=0,atol=1e-12)
        page.click('#wtPlot')
        assert ev('[trace,Z,tab]')==[120,185,5]
        open_panel()
        assert save()==tied
        page.fill('#wtData',CSV.replace('210.5','149'))
        assert page.is_disabled('#wtSave')
        page.click('#wtRun')
        assert 'increase' in page.inner_text('#wtStatus')
        page.fill('#wtData',CSV)
        page.fill('#wtHz','250')
        page.click('#wtRun')
        assert 'Nyquist' in page.inner_text('#wtStatus')
        assert not errors,errors
        print('Fractional arrivals, coefficients, 41 lags, polarity, trace delay, offline linking and input guards passed.')
        browser.close()


if __name__=='__main__':
    if len(sys.argv)==3 and sys.argv[1]=='--fixture':
        folder=Path(sys.argv[2])
        folder.mkdir()
        (folder/'Vertical.sgy').write_bytes(survey(reference()[2]))
        (folder/'Vertical.csv').write_text(CSV)
    else:
        run()
