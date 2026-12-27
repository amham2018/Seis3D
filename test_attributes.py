"""Browser regression for SEG-Y layouts, gate QC and attribute export."""
import csv
import shutil
import struct
import sys
import tempfile
from pathlib import Path

import numpy as np
import segyio
from playwright.sync_api import sync_playwright


def survey(path, fmt, endian, traces, binary=None, unknown=False):
    data = bytearray(b'C01 TEST'.ljust(3200) + bytes(400))
    for offset, value in [(3216, 2000), (3220, len(traces[0]) if binary is None else binary),
                          (3224, fmt), (3228, 4), (3502, int(binary is None)), (3504, -int(unknown))]:
        struct.pack_into(endian+'h', data, offset, value)
    data[3500] = 2
    struct.pack_into(endian+'I', data, 3296, 0x01020304)
    if unknown:
        data.extend('C01 SECOND'.ljust(3200).encode('cp037'))
        data.extend('((SEG: EndText))'.ljust(3200).encode('cp037' if endian == '<' else 'ascii'))
    for i, samples in enumerate(traces):
        h = bytearray(240)
        struct.pack_into(endian+'HH', h, 114, 0 if binary and not i else len(samples), 2000)
        struct.pack_into(endian+'ii', h, 188, 100+i//2, 200+i%2)
        data.extend(h)
        for x in samples:
            if fmt == 5:
                data.extend(struct.pack(endian+'f', x))
            else:
                data.extend(x.to_bytes(3 if fmt in (7, 15) else 8,
                                       'big' if endian == '>' else 'little', signed=fmt in (7, 9)))
    path.write_bytes(data)


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    root = Path(folder)
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    t = browser.new_page()
    errors = []
    t.on('pageerror', lambda e: errors.append(e.stack))
    t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    t.wait_for_function('D.demo')
    t.set_default_timeout(10000)
    ev = t.evaluate

    def load(path):
        t.set_input_files('#file', str(path))
        t.click('#readSegy')
        t.wait_for_function('name=>D.name===name&&!D.preview', arg=path.name)

    for fmt, bits in [(7, 23), (15, 24), (9, 63), (12, 64)]:
        samples = [-2**bits if fmt in (7, 9) else 0, 1, 256, 2**bits-1]
        for order in '<>':
            file = root/f'int{fmt}-{order=="<"}.sgy'
            survey(file, fmt, order, [samples], unknown=True)
            load(file)
            assert ev("D.start===10000 && D.text.includes('SECOND') && D.text.includes('EndText')")
            np.testing.assert_array_equal(np.asarray(ev('Array.from(D.values)'), dtype='f'), np.array(samples, dtype='f'))

    broken = root/'missing-end.sgy'
    broken.write_bytes(file.read_bytes()[:6800] + file.read_bytes()[10000:])
    t.set_input_files('#file', str(broken))
    t.wait_for_function("document.querySelector('#layoutInfo').textContent.includes('Missing SEG EndText')")
    assert t.is_disabled('#readSegy')
    ev('closeLab()')
    assert ev("""()=>{
        const v=windowAttribute(new Float32Array([1,NaN,3]),3,{attr:7,radius:1})
        const g=windowAttribute(new Float32Array([1,-1,0]),1,{attr:11,radius:0,grid:[0,-1,1,2],width:2})
        const peak=windowAttribute(new Float32Array([1e18,1,1,1]),4,{attr:7,radius:1})
        return peak[2]===1 && v[0]===1 && Number.isNaN(v[1]) && v[2]===3 && g.every(x=>x===0)
    }""")
    for binary in (0, 2):
        file = root/f'variable{binary}.sgy'
        survey(file, 5, '>', [[1, 2], [3, 4, 5, 6]], binary)
        load(file)
        assert ev('D.variable && D.n===4 && Number.isNaN(amp(0,2)) && amp(1,3)===6')
        assert ev('measure();stats[3]===0')
    file = root/'grid.sgy'
    data = np.array([[1, -2, 3, -4]*32]*2 + [[-1, 2, -3, 4]*32, [100]+[0]*127], dtype=float)
    survey(file, 5, '>', data)
    load(file)
    ev('qc();reviewGate()')
    assert ev("issues['Identical samples to previous trace']") == [1]
    assert ev("issues['Isolated amplitude spike']") == [3]
    t.fill('#gateB', '3')
    t.fill('#maxGate', '4')
    t.click('#checkGate')
    t.select_option('#gateMetric','1')
    t.locator('#gateMap').click(position={'x':10,'y':10})
    assert 'Source trace 1 · IL 100 · XL 200 · Absolute peak 4' in t.inner_text('#gateReadout')
    with t.expect_download() as dl:
        t.click('#gateCsv')
    with dl.value.path().open() as f:
        rows = list(csv.DictReader(f))
    assert rows[-1]['Source trace']=='4' and rows[-1]['Status']=='Outside limits'
    assert np.isclose(float(rows[0]['RMS']), np.sqrt(7.5))
    t.click('#inspectGate')
    assert ev('pool') == [3]
    ev('qc();reviewGate()')
    t.click('#checkGate')
    box = t.locator('#gateMap').bounding_box()
    t.locator('#gateMap').click(position={'x':box['width']*0.75,'y':box['height']*0.75})
    assert 'Source trace 4' in t.inner_text('#gateReadout'), t.inner_text('#gateReadout')
    t.click('#gateTrace')
    assert ev('tab===5 && trace===3')
    ev('chooseAll()')
    for kind in [8, 9, 10, 11, 7]:
        t.click('button[onclick="processPanel(true)"]')
        t.select_option('#attr', str(kind))
        t.fill('#windowRadius', '1')
        t.click('button[onclick="applyProcess()"]')
        t.wait_for_function('kind=>processed && pipeline.startsWith(attributeNames[kind])', arg=kind)
        expected = []
        for i in range(data.shape[1]):
            w = data[:, max(0, i-1):i+2]
            expected.append({7: np.sqrt((w*w).mean(1)), 8: abs(w).mean(1), 9: (w*w).sum(1),
                             10: w.std(1), 11: np.full(4, (w.sum(0)**2).sum()/(4*(w*w).sum()))}[kind])
        np.testing.assert_allclose(ev('Array.from(processed)'), np.array(expected).T.ravel(), atol=1e-6)
    ev('toggleProcess();toggleProcess();exportPanel()')
    with t.expect_download() as dl:
        ev("exportData('sgy')")
    with segyio.open(str(dl.value.path()), ignore_geometry=True) as s:
        assert b'Window RMS' in dl.value.path().read_bytes()[:3200] and s.bin[segyio.BinField.Interval]==2000
        assert s.header[3][189]==101 and s.header[3][193]==201
        np.testing.assert_allclose(s.trace.raw[:], np.array(expected).T, atol=1e-6)
    assert not errors, errors
    browser.close()
    print('Reader, gate, volume attributes and SEG-Y round trip passed.')
