"""Check loaded geometry and source identity on deterministic synthetic surveys."""
from pathlib import Path
import shutil
import struct
import sys
import tempfile

import numpy as np
from openzgy.api import ZgyWriter
from playwright.sync_api import sync_playwright


def records(path, sort=0, grid=False, gathers=False):
    su = path.suffix == '.su'
    order = '<' if su else '>'
    buf = bytearray()
    if not su:
        buf.extend(b'C01 IMPORT MATRIX'.ljust(3200)+bytes(400))
        for pos, value in [(3216,2000),(3220,8),(3224,5),(3228,sort),(3500,256),(3502,1)]:
            struct.pack_into('>H',buf,pos,value)
    for i in range(6):
        h = bytearray(240)
        if gathers:
            struct.pack_into(order+'ii',h,8,10+i%2,[3,1,1,2,2,3][i])
            struct.pack_into(order+'i',h,20,20+i//3)
            struct.pack_into(order+'i',h,36,[100,-100,0,0,50,50][i])
        struct.pack_into(order+'HH',h,114,8,2000)
        if grid:
            struct.pack_into(order+'ii',h,188,100+i//3,200+i%3)
        buf.extend(h+struct.pack(order+'8f',*[8*i+k for k in range(8)]))
    path.write_bytes(buf)


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    root = Path(folder)
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    page.set_default_timeout(15000)
    errors = []
    page.on('pageerror', lambda e:errors.append(e.stack))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    page.wait_for_function('D.demo')
    ev = page.evaluate

    def review(name, grid=False, mode='0'):
        page.set_input_files('#file',str(root/name))
        if name.endswith('.sgy'):
            page.select_option('#geometry',mode)
            page.click('#readSegy')
        page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
        assert ev('volume') == grid, name
        np.testing.assert_array_equal(ev('Array.from(D.values)'),np.arange(48))
        page.click('button[onclick="surveyPanel()"]')
        return page.inner_text('#importReview')

    records(root/'line.sgy')
    assert 'Insufficient evidence' in review('line.sgy')
    assert ev('sectionType===3')
    ev('closeLab()')
    records(root/'stack.sgy',4,True)
    assert 'Stacked by sort code' in review('stack.sgy',True)
    ev('closeLab()')
    records(root/'conflict.sgy',4,True,True)
    label = review('conflict.sgy',True,'2')
    assert 'Conflicting evidence' in label and 'User selected stacked grid' in label
    ev('closeLab()')
    for name in ('shot.sgy','shot.su'):
        records(root/name,5,gathers=True)
        assert 'Likely prestack' in review(name)
        assert ev('gatherEvidence(1,2).count===2 && gatherEvidence(3,5).count===2')
        page.fill('#gatherId','999')
        page.click('#inspectGather')
        assert 'absent' in page.inner_text('#warning') and ev('pool.length===6')
        page.fill('#gatherId','10')
        page.click('#inspectGather')
        assert ev('tab===1 && sectionType===3 && pool.map(sourceId).join()==="3,5,1"')
        ev('switchTab(3);surveyPanel()')
        page.select_option('#gatherKey','1')
        page.click('#inspectGather')
        assert ev('tab===1 && pool.map(sourceId).join()==="2,3,1"')
        ev('surveyPanel()')
        page.select_option('#gatherKey','1')
        page.fill('#gatherId','21')
        page.click('#inspectGather')
        assert ev('pool.map(sourceId).join()==="4,5,6"')
    cube = np.arange(48,dtype='f').reshape(2,3,8)
    np.save(root/'line.npy',cube.reshape(6,8))
    np.save(root/'cube.npy',cube)
    with ZgyWriter(str(root/'cube.zgy'),size=cube.shape,annotstart=(100,200),annotinc=(1,1)) as z:
        z.write((0,0,0),cube)
    for name in ('line.npy','cube.npy','cube.zgy'):
        assert 'stack status unknown' in review(name,name.startswith('cube'))
        ev('closeLab()')
    assert not errors, errors
    browser.close()
    print('Import matrix and gather identity passed.')
