"""Verify a record-count repair against raw bytes, then reopen the copy."""
import json
import os
from pathlib import Path
import shutil
import struct
import sys

from playwright.sync_api import sync_playwright


def synthetic(endian):
    data = bytearray(b'C01 SYNTHETIC HEADER CHECK'.ljust(3200) + bytes(400))
    for byte, value in [(3217, 2000), (3221, 128), (3225, 5), (3229, 2),
                        (3501, 256), (3503, 1)]:
        struct.pack_into(endian+'H', data, byte-1, value)
    for j in range(96):
        header = bytearray(240)
        ns = [256, 0, 128, 128][j % 4]
        for byte, value in [(1, j+1), (5, j+1), (9, 120+j//12), (13, 1+j%12),
                            (73, 410000+j), (77, 3020000), (81, 411000+j), (85, 3020010),
                            (189, 500+j//12), (193, 200+j%12)]:
            struct.pack_into(endian+'i', header, byte-1, value)
        for byte, value in [(71, -10), (89, 3 if j % 3 == 0 else 1), (115, ns), (117, 2000)]:
            struct.pack_into(endian+'H', header, byte-1, value & 65535)
        data.extend(header)
        data.extend(struct.pack(endian+'128f', *(i-j/128 for i in range(128))))
    return bytes(data)


def verify_copy(page, data, endian, expected, screenshots=False):
    page.evaluate('qc()')
    page.click('#recordCheck')
    page.wait_for_selector('#rcRows', timeout=5000)
    assert page.is_disabled('#rcSave')
    if screenshots:
        for width, height, theme in [(1440, 900, 0), (1200, 760, 8), (1440, 900, 8), (1200, 760, 0)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.evaluate(f'setTheme({theme})')
            page.select_option('#rcFilter', index=0 if width==1440 else 2)
            page.locator('#rcRows button').nth(0 if width==1440 else 3).click()
            if width==1200:
                page.check('#rcConfirm')
            else:
                page.uncheck('#rcConfirm')
            assert page.evaluate('rcSplit.scrollWidth<=rcSplit.clientWidth+1')
            if os.getenv('SEIS3D_LOG_DIR'):
                page.mouse.move(1, 1)
                page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'counts-{width}-{theme}.png')
        page.uncheck('#rcConfirm')
        page.select_option('#rcFilter', index=0)
        page.click('#rcNext')
        assert page.inner_text('#rcTrace')=='Trace 51'
        page.select_option('#rcGroup', label='256 / 3 (8)')
        assert page.locator('#rcRows tr').count()==8
    with page.expect_download() as dl:
        page.click('#rcReport')
    report = json.loads(dl.value.path().read_text())
    assert (report['conflicts'], report['missing'], report['angular']) == expected
    ns = struct.unpack_from(endian+'H', data, 3220)[0]
    fmt = struct.unpack_from(endian+'H', data, 3224)[0]
    stride = 240 + {1:4, 3:2, 5:4}[fmt]*ns
    assert len(data)==3600+stride*len(report['records'])
    control = bytearray(data)
    for j, row in enumerate(report['records']):
        pos = 3600 + j*stride
        old = struct.unpack_from(endian+'H', data, pos+114)[0]
        assert (row['trace'], row['byteOffset'], row['ns']) == (j+1, pos+114, old)
        assert row['units']==struct.unpack_from(endian+'h', data, pos+88)[0]
        assert row['scale']==struct.unpack_from(endian+'h', data, pos+70)[0]
        assert row['xy']==list(struct.unpack_from(endian+('2i' if report['mode']=='Stacked' else '4i'),
                                                  data, pos+(180 if report['mode']=='Stacked' else 72)))
        divisor = 3600 if row['units']==2 else 1
        scale = row['scale'] or 1
        scaled = [x*(scale if scale>0 else -1/scale)/divisor for x in row['xy']]
        assert row['invalid']==(row['units'] in (2, 3) and
                                any(abs(x)>(180, 90)[i%2] for i,x in enumerate(scaled)))
        struct.pack_into(endian+'H', control, pos+114, ns)
    page.check('#rcConfirm')
    with page.expect_download() as dl:
        page.click('#rcSave')
    copy = dl.value.path()
    assert copy.read_bytes()==control
    assert page.is_disabled('#rcSave')
    page.evaluate('closeLab()')
    print(fmt, endian, len(report['records']), 'traces, exact copy except planned counts', expected, flush=True)
    return copy


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('chromium'))
        page = browser.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(sys.argv[1])
        page.wait_for_function('D.demo')
        page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
        page.context.set_offline(True)
        page.reload()
        page.wait_for_function('D.demo')

        def load(name, data):
            page.set_input_files('#file', dict(name=name, mimeType='application/octet-stream', buffer=data))
            page.click('#skipSegy')
            page.wait_for_function('name=>D.name===name&&!D.preview', arg=name)
        for endian in ('>', '<'):
            data = synthetic(endian)
            load('Shelf-96.sgy', data)
            copy = verify_copy(page, data, endian, (24, 24, 32), endian=='>')
            assert page.evaluate('D.lengthConflicts===24')
            load('Shelf-96-counts.sgy', copy.read_bytes())
            assert page.evaluate('!D.lengthConflicts')
            page.evaluate('editPanel()')
            page.click('#recordCheck')
            page.wait_for_selector('#rcConfirm')
            assert page.is_disabled('#rcConfirm') and page.is_disabled('#rcSave')
            page.select_option('#rcFilter', index=2)
            page.locator('#rcRows button').nth(1).click()
            page.click('#rcOpen')
            assert page.evaluate('trace===3 && tab===5')
        assert not errors, errors
        browser.close()


if __name__=='__main__':
    run()
