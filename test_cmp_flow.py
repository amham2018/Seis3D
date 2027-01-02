"""Independent CMP arrival, statics, stretch mute, stack and replay checks."""
import json
import os
from pathlib import Path
import shutil
import struct
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def fixture():
    samples = np.arange(551)*2 + 40
    offsets = np.arange(-1000, 1001, 50)
    corrections = (np.arange(41)*7 % 13 - 6)*2
    gather = np.zeros((41, len(samples)))
    for t0, a in [(270, -.48), (480, 1), (655, .38), (850, -.82), (995, .56)]:
        t = np.sqrt(t0**2 + (offsets/2.2)**2) - corrections
        u = (np.pi*.027*(samples[None, :] - t[:, None]))**2
        gather += a*(1-2*u)*np.exp(-u)
    return samples, offsets, corrections, gather.astype('>f4')


def segy():
    samples, offsets, _, values = fixture()
    data = bytearray(b'C01 SYNTHETIC CMP'.ljust(3200)+bytes(400))
    for pos, v in [(3217, 2000), (3221, len(samples)), (3225, 5), (3229, 2),
                   (3255, 1), (3501, 256), (3503, 1)]:
        struct.pack_into('>H', data, pos-1, v)
    for i, offset in enumerate(offsets):
        h = bytearray(240)
        for pos, value in [(9, i+1), (13, 1), (21, 704), (25, i+1), (37, offset)]:
            struct.pack_into('>i', h, pos-1, value)
        struct.pack_into('>h', h, 28, 1)
        struct.pack_into('>hHH', h, 108, 40, 0, 0)
        struct.pack_into('>HH', h, 114, len(samples), 2000)
        data.extend(h+values[i].tobytes())
    return bytes(data)


def reference(page, flow):
    time, offsets, shifts, gather = fixture()
    assert flow['parameters']['shifts'] == shifts.tolist()
    assert flow['velocity'] == 2200 and time[flow['sample']] == 480
    assert flow['traces'] == [[i+1, x] for i, x in enumerate(offsets)]
    tx = np.sqrt(time[None, :]**2+(offsets[:, None]/2.2)**2)
    corrected = np.array([np.interp(t-s, time, row, left=np.nan, right=np.nan)
                          for t, s, row in zip(tx, shifts, gather)])
    corrected[tx > time*1.5+1e-10] = np.nan
    fold = np.isfinite(corrected).sum(axis=0)
    stack = np.nansum(corrected, axis=0)/fold
    assert flow['fold'] == fold.tolist()
    assert fold[0] < fold[220] == 41
    error = np.max(np.abs(stack - flow['stack']))
    assert error < 2e-7, error
    # Inspect the actual corrected amplitudes as well as the exported mean.
    report = page.evaluate("""flow=>{
      const g=flow.source==='model'?cmpReference():cmpLoaded(flow.cdp)
      const r=cmpScan(g,flow.parameters)
      return {samples:Array.from(r.correct(flow.velocity).out,x=>Number.isFinite(x)?x:null),
              semblance:r.scan[40*g.n+flow.sample]}
    }""", flow)
    actual = np.array(report['samples'], dtype=float).reshape(corrected.shape)
    np.testing.assert_allclose(actual, corrected, rtol=0, atol=2e-7, equal_nan=True)
    gate = corrected[:, 214:227]
    coherence = np.sum(gate.sum(axis=0)**2)/(41*np.sum(gate**2))
    assert abs(report['semblance'] - coherence) < 1e-7
    residual = max(abs(time[np.argmax(np.abs(row[210:231]))+210]-480) for row in actual)
    assert residual <= 2
    print(flow['source'], 'stack max error', error, 'peak residual ms', residual, 'fold', fold[0], fold[220], flush=True)


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
        page = browser.new_page(viewport=dict(width=1440, height=900))
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(sys.argv[1].split('#')[0]+'#nordbank')
        page.wait_for_function('D.demo')
        page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
        page.context.set_offline(True)
        page.reload()
        page.wait_for_function('D.demo')
        page.set_default_timeout(7000)

        def show():
            page.click('#menus button:text-is("Process")')
            page.click('#popup button:has-text("CMP velocity and stack")')
            print(page.inner_text('#cmpStatus'), page.input_value('#cmpVel'), page.inner_text('#cmpResult'), flush=True)

        def snap(key):
            if os.getenv('SEIS3D_LOG_DIR'):
                page.mouse.move(2, 2)
                page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(key+'.png'))
            assert page.evaluate('cmpDesk.clientWidth>=cmpDesk.scrollWidth-1 && cmpFrame.clientWidth>=cmpFrame.scrollWidth-1')

        def save():
            with page.expect_download() as dl:
                page.click('#cmpSave')
            return json.loads(dl.value.path().read_text())

        def replay(flow, expected):
            page.set_input_files('#cmpFile', dict(name='flow.json', mimeType='application/json',
                                                   buffer=json.dumps(flow).encode()))
            page.wait_for_function('s=>cmpStatus.textContent.includes(s)', arg=expected)

        show()
        snap('first')
        model = save()
        reference(page, model)
        assert '0.9791' in page.inner_text('#cmpResult')
        for width, height, theme in [(1440, 900, 0), (1200, 760, 8), (1440, 900, 8), (1200, 760, 0)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.evaluate(f'setTheme({theme})')
            page.click('#cmpZero')
            assert page.is_disabled('#cmpSave')
            page.click('#cmpRun')
            snap(f'zero-{width}-{theme}')
            page.click('#cmpReset')
            page.click('#cmpRun')
            snap(f'pick-{width}-{theme}')
        # Pointer selection on the spectrum at 1800 m/s, near 480 ms.
        box = page.locator('#cmpChart').bounding_box()
        width = (round(box['width'])-92)//3.55
        page.mouse.click(box['x']+55+2*(width+9)+width*20.5/81,
                         box['y']+46+(box['height']-76)*220.5/551)
        assert page.input_value('#cmpVel') == '1800'
        page.fill('#cmpTime', '480')
        page.fill('#cmpVel', '1800')
        page.click('#cmpApply')
        assert save()['velocity'] == 1800
        snap('slow')
        page.click('#cmpPeak')
        assert page.input_value('#cmpVel') == '2200'
        page.fill('#cmpTime', '40')
        page.click('#cmpPeak')
        assert page.is_disabled('#cmpSave')
        page.fill('#cmpStretch', '-1')
        page.click('#cmpRun')
        assert page.is_disabled('#cmpSave')
        replay(model, 'Replay verified')
        assert save() == model
        replay({**model, 'stack': []}, 'differs')
        page.evaluate('closeLab()')
        page.set_input_files('#file', dict(name='Mesa.sgy', mimeType='application/octet-stream', buffer=segy()))
        page.click('#skipSegy')
        page.wait_for_function("D.name==='Mesa.sgy'&&!D.preview")
        show()
        page.select_option('#cmpSource', index=1)
        page.fill('#cmpCdp', '704')
        page.click('#cmpRead')
        print(page.inner_text('#cmpStatus'), flush=True)
        for i, shift in enumerate(fixture()[2]):
            page.locator('#cmpRows input').nth(i).fill(str(shift))
        page.click('#cmpRun')
        loaded = save()
        reference(page, loaded)
        page.evaluate('closeLab()')
        show()
        replay(loaded, 'Replay verified')
        assert save() == loaded
        assert page.input_value('#cmpCdp') == '704'
        snap('replay')
        page.evaluate('D.values[5]=1.75')
        replay(loaded, 'fingerprint mismatch')
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    run()
