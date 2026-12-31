"""Linked cursor fidelity on a sparse, reverse-ordered SEG-Y grid."""
from pathlib import Path
import shutil
import struct
import sys
import tempfile

from playwright.sync_api import sync_playwright


def sparse_grid():
    header = bytearray(b'C01 LINKED'.ljust(3200) + bytes(400))
    for offset, value in [(3216, 2000), (3220, 8), (3224, 5), (3228, 4), (3500, 256), (3502, 1)]:
        struct.pack_into('>H', header, offset, value)
    for i in [5, 4, 3, 2, 0]:
        record = bytearray(240)
        struct.pack_into('>h', record, 108, -6)
        struct.pack_into('>HH', record, 114, 8, 2000)
        struct.pack_into('>ii', record, 188, 100+i//3, 200+i%3)
        header.extend(record + struct.pack('>8f', *(100*i+k for k in range(8))))
    return header


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    path = Path(folder)/'sparse.sgy'
    path.write_bytes(sparse_grid())
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    ev = page.evaluate
    page.wait_for_function('D.demo')
    page.set_input_files('#file', path)
    page.click('#skipSegy')
    page.wait_for_function("D.name==='sparse.sgy'&&!D.preview")
    assert ev("volume")
    page.select_option("#mode",index=0)
    ev('A=1;B=0;Z=0;switchTab(0);yaw=0;pitch=1.52;paint()')
    w,h = ev('[W,L]')
    page.locator('#view').click(position=dict(x=w/2,y=h/2-min(.56*w,.68*h)*.224))
    assert ev('[B,A,Z]')==[1,0,0]
    assert 'Missing bin' in page.inner_text('#linkedReadout')
    assert ev("[2,5].every(i=>$('tabs').children[i].disabled)")
    page.keyboard.press('ArrowRight')
    assert ev('sourceId(trace)===2')
    page.select_option('#mode', index=2)

    def pick(tile, fx, fy):
        w, h = ev('[W,L]')
        page.locator('#view').click(position=dict(
            x=tile%2*w/2+36+fx*(w/2-60), y=tile//2*h/2+40+fy*(h/2-65)))

    def check(i, z):
        record = [5, 4, 3, 2, 0].index(i)
        assert ev('[A,B,Z,trace]') == [i//3, i%3, z, record]
        text = page.inner_text('#linkedReadout')
        for part in [f'Time (ms) {2*z-6}', f'Source trace {record+1}', f'Raw amplitude {100*i+z}']:
            assert part in text, text

    pick(2, .9, .75)
    pick(3, .01, .5)
    check(5, 0)
    page.keyboard.press('ArrowUp')
    check(5, 0)
    pick(3, .99, .5)
    check(5, 7)
    page.keyboard.press('ArrowDown')
    check(5, 7)
    pick(0, .1, .31)
    check(3, 2)
    pick(1, .2, .44)
    check(0, 3)
    page.keyboard.press('Shift+ArrowRight')
    assert 'Missing bin' in page.inner_text('#linkedReadout')
    assert ev("[2,5].every(i=>$('tabs').children[i].disabled)")
    pick(3, .9, .5)
    assert ev('Z===3 && tab===0')
    page.keyboard.press('ArrowRight')
    check(4, 3)
    assert ev("[2,5].every(i=>!$('tabs').children[i].disabled)")
    ev('qc();reviewGate()')
    page.click('#checkGate')
    page.locator('#gateMap').click(position={'x':10,'y':10})
    assert 'Source trace 5' in page.inner_text('#gateReadout')
    page.click('#gateTrace')
    assert ev('tab===5 && trace===4')
    page.click('#tabs button:first-child')
    check(0, 3)
    page.set_viewport_size(dict(width=390, height=844))
    page.wait_for_function('W<400 && W>=280 && L>210')
    pick(3, .99, .5)
    check(0, 7)
    assert ev('document.documentElement.scrollWidth<=innerWidth')
    assert not errors, errors
    browser.close()
