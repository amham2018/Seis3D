"""Exercise the diagnostics and SEG-D reader with independent browser fixtures."""
import csv
import json
import shutil
import struct
import sys
from playwright.sync_api import sync_playwright


def shot(code, values):
    data = bytearray(128 + 32 * 32)
    struct.pack_into('>H', data, 2, code)
    data[11], data[22], data[27], data[28], data[30] = 32, 32, 1, 1, 0x32
    data[128:168] = struct.pack('>10I', 1, 2000, 1, 0, 1, 0, 1, 0, len(values), code)
    data.extend(b'\x00\x01\x01\x01' + bytes(16))
    for x in values:
        data.extend(x.to_bytes(3, 'big', signed=True) if code == 0x8036
                    else struct.pack({0x8038: '>i', 0x8058: '>f', 0x8080: '>d'}[code], x))
    return data


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport=dict(width=1440, height=900))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8100/#nordbank')
    page.wait_for_function('D.demo')
    ev = page.evaluate
    ev('''() => {
      D.values.fill(0,0,D.n)
      D.values[D.n]=NaN
      D.values.fill(-2,D.n*2,D.n*3)
      D.values[3*D.n+32]=10000
    }''')
    page.get_by_text('QC', exact=True).first.click()
    page.get_by_text('Signal diagnostics…', exact=True).first.click()
    page.wait_for_selector('#sdResults')
    page.select_option('#sdPlot',index=1)
    assert 'Hann' in page.inner_text('#sdDetail')
    page.select_option('#sdPlot',index=0)
    for key in ['Json','Csv']:
        with page.expect_download() as req:
            page.click('#sd'+key)
        path = req.value.path()
        if key=='Json':
            report=json.loads(path.read_text())
            assert report['counts']['Zero signal']>=1 and report['counts']['Non-finite']==1
            assert report['counts']['Flat']>=1 and report['counts']['Spike']>=1
        else:
            with path.open() as f:
                rows=list(csv.DictReader(f))
            assert len(rows)==ev('D.count') and rows[1]['nonfinite']=='1'
    page.fill('#sdLo','-1')
    page.click('#sdRun')
    assert page.is_disabled('#sdCsv')
    page.fill('#sdLo','1')
    page.click('#sdRun')
    page.wait_for_selector('#sdResults')
    page.select_option('#sdFilter','3')
    page.click('#sdRows button')
    page.click('#sdOpen')
    assert ev('trace===2 && tab===5')
    print('Diagnostics, injected faults, exports and trace linkage passed', flush=True)
    samples=[[-8388608,-1,0,8388607],[-14000000,0,100,14444444],[-1.25,1.25,2,3],[0.25,-8.5,2,0]]
    data=b''.join(shot(c,x) for c,x in zip([0x8036,0x8038,0x8058,0x8080],samples))
    def load(name,buf):
        page.set_input_files('#file',dict(name=name,mimeType='application/octet-stream',buffer=buf))
    for index,x in enumerate(samples):
        name=str(index)+'.segd'
        load(name,data)
        page.wait_for_selector('#exchangeLoad')
        page.select_option('#exchangeKey',str(index))
        page.click('#exchangeLoad')
        page.wait_for_function('name=>D.name===name',arg=name)
        assert ev('Array.from(D.values)')==x and ev('D.dt')==2
    load('truncated.segd',data[:-1])
    page.wait_for_selector('#warning:not(:empty)')
    assert ev('D.name')==name and not errors,errors
    print('SEG-D four encodings, record selection and truncation passed')
    browser.close()
