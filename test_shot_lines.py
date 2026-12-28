"""Validate line/shot navigation, QC, and cross-window duplicate detection."""
import csv
import shutil
import sys
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright


def fixture(path, large=False):
    su = path.suffix == '.su'
    order = '<' if su else '>'
    n = 300004 if large else 8
    rows = np.zeros((n,256),dtype='u1')

    def word(byte, values, kind='i4'):
        array = np.broadcast_to(values, (n,)).astype(order+kind)
        rows[:,byte-1:byte-1+array.itemsize] = array.view('u1').reshape(n,-1)

    line = np.zeros(n,dtype=int)
    shot = np.ones(n,dtype=int)
    channel = np.arange(1,n+1)
    line[-8:] = [0,-7,0,-7,-7,0,5,5]
    shot[-8:] = [77]*6+[88,88]
    channel[-8:] = [1,1,2,2,2,3,2,4]
    word(9,shot)
    word(13,channel)
    word(17,line)
    word(73,100)
    word(81,100)
    word(89,1,'i2')
    word(115,4,'u2')
    word(117,2000,'u2')
    word(241,np.arange(1,n+1),'f4')
    with path.open('wb') as out:
        if not su:
            header = bytearray(b'C01 SHOT LINES'.ljust(3200)+bytes(400))
            for pos,v in [(3216,2000),(3220,4),(3224,5),(3228,5),(3500,256),(3502,1)]:
                header[pos:pos+2]=v.to_bytes(2,'big')
            out.write(header)
        rows.tofile(out)
    groups = defaultdict(list)
    for i in range(n-8,n):
        groups[int(line[i]),int(shot[i])].append(i+1)
    counts = Counter(zip(line,shot,channel))
    duplicates = [i for i,key in enumerate(zip(line,shot,channel),1) if counts[key]>1]
    return groups,duplicates


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    page.set_default_timeout(30000)
    errors = []
    page.on('pageerror',lambda e:errors.append(e.stack))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    page.wait_for_function('D.demo')
    ev = page.evaluate
    for name in ['small.sgy','small.su','boundary.sgy']:
        file = Path(tmp)/name
        large = name=='boundary.sgy'
        groups,expected = fixture(file,large)
        page.set_input_files('#file',str(file))
        if name.endswith('.sgy'):
            page.click('#skipSegy')
        page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
        if not large:
            assert ev('shots')==[77,88]
            ev('qc()')
            assert sorted(ev("issues['Repeated shot / channel'].map(sourceId)"))==[1,2,3,4,5]
        ev('surveyPanel()')
        for byte in ('6','9','16','238'):
            page.fill('#shotLine',byte)
            page.click('#groupByLine')
            assert 'outside' in page.inner_text('#warning')
        page.fill('#shotLine','17')
        page.click('#groupByLine')
        assert ev('sectionType===2 && shotLineByte()===17 && pool.length===D.count')
        assert ev('surveyFacts(0,[]).geometry.shotLineByte')==17
        if large:
            ev('qc();scanEntireFile()')
            page.wait_for_selector('#fullCsv',timeout=90000)
            with page.expect_download() as dl:
                page.click('#fullCsv')
            with dl.value.path().open() as f:
                ids = [int(r['Trace ID']) for r in csv.DictReader(f) if r['Check']=='Repeated shot / channel']
            assert sorted(ids)==expected,ids
            ev('closeLab();jump(1)')
            page.wait_for_function('D.offset===300000 && !D.preview')
            assert ev('shotLineByte()===17 && shots.length===3')
            print(name, ids, flush=True)
            continue
        for i,((line,shot),ids) in enumerate(groups.items(),1):
            page.fill('#nS',str(i))
            page.press('#nS','Enter')
            assert ev('gather().map(sourceId)')==ids
            assert f'{line} / {shot}' in page.inner_text('#shotCaption')
        ev('linkTrace(1);switchTab(1)')
        assert ev('S===1 && gather().join()==="1,3,4"')
        ev("gatherPanel();$('move').value=2;$('intercept').value=10;gatherProcess()")
        assert ev("Array.from({length:8},(_,j)=>amp(j,0))")==[1,0,3,0,0,6,7,8]
        ev('clearProcess();qc()')
        assert ev("issues['Repeated shot / channel'].map(sourceId)")==expected
        assert ev("issues['Channel gap in review order'].map(sourceId)")==[8]
        assert 'line byte 17' in page.inner_text('#lab')
        ev('shotReview()')
        with page.expect_download() as dl:
            page.click('#saveShots')
        with dl.value.path().open() as f:
            rows = list(csv.DictReader(f))
        assert [(int(r['Line']),int(r['Shot'])) for r in rows]==list(groups)
        assert [int(r['Repeats']) for r in rows]==[0,1,0]
        assert [int(r['Gaps']) for r in rows]==[0,0,1]
        assert all(r['Line byte']=='17' for r in rows)
        page.click('[data-shot="1"]')
        assert ev('pool.map(sourceId)')==groups[-7,77]
        assert 'Line byte 17 = -7' in page.inner_text('#summary')
        ev('surveyPanel()')
        page.click('#groupByShot')
        assert ev('shots')==[77,88] and ev('gather().length===6')
        print(name,expected,flush=True)
    assert not errors,errors
    browser.close()
