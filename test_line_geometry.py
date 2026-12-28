"""Check 2D line identity and positional QC against independent NumPy records."""
import csv
import json
from pathlib import Path
import shutil
import struct
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright


def fixture(path, count):
    su = path.suffix == '.su'
    order = '<' if su else '>'
    dtype = np.dtype(dict(names=['line','pos','scalar','sx','gy','units','ns','dt','samples'],
                          formats=[order+x for x in ['i4','i4','i2','i4','i4','i2','u2','u2','4f4']],
                          offsets=[16,20,70,72,84,88,114,116,240], itemsize=256))
    data = np.zeros(count,dtype=dtype)
    data['ns'],data['dt'] = 4,2000
    data['line'],data['pos'] = 12,np.arange(count)+1
    idx = [0,1,2,3,count-4,count-3,count-2,count-1]
    data['line'][idx] = [-7,0,-7,0,-7,-7,-7,0]
    data['pos'][idx] = [110,110,108,108,108,104,0,105]
    data['scalar'],data['sx'],data['gy'],data['units'] = -10,1234,-4321,1
    data['scalar'][-2],data['units'][-2] = 2,3
    data['samples'][:,0] = np.arange(count)+1
    with path.open('wb') as f:
        if not su:
            h = bytearray(b'C01 LINE CHECK'.ljust(3200)+bytes(400))
            for pos,v in [(3216,2000),(3220,4),(3224,5),(3500,256),(3502,1)]:
                struct.pack_into('>H',h,pos,v)
            f.write(h)
        data.tofile(f)
    return data


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    ev,wait = page.evaluate,page.wait_for_function
    wait('D.demo')

    def panel():
        ev('surveyPanel()')
        page.click('#lines2D')

    def snapshot():
        page.click('#surveyInfo')
        with page.expect_download() as dl:
            page.click('#saveFacts')
        result = json.loads(dl.value.path().read_text())
        ev('closeLab()')
        return result

    for suffix,count in [('sgy',8),('su',8),('sgy',300008)]:
        path = Path(tmp)/f'lines{count}.{suffix}'
        records = fixture(path,count)
        page.set_input_files('#file',path)
        if suffix=='sgy':
            page.click('#skipSegy')
        wait('name=>D.name===name&&!D.preview',arg=path.name)
        panel()
        page.fill('#lineByte2D','19')
        page.click('#apply2D')
        assert 'non-overlapping' in page.inner_text('#warning')
        page.fill('#lineByte2D','17')
        page.fill('#step2D','2')
        page.click('#apply2D')
        assert ev('lineMapping().position===21 && !shotLineByte()')
        if count==8:
            result = ev('lineStats(lineMapping()).summary')
            assert result==dict(line=17,position=21,step=2,lines=2,traces=8,zero=1,repeats=1,gaps=1,irregular=1),result
            page.fill('#lineId2D','0')
            page.click('#view2D')
            assert ev('pool.map(sourceId)')==[2,4,8]
            panel()
        page.fill('#lineId2D','-7')
        page.click('#view2D' if count==8 else '#full2D')
        wait('pool.length===5&&sectionType===3&&tab===1')
        expected = np.flatnonzero(records['line']==-7)
        assert ev('pool.map(sourceId)')==(expected+1).tolist()
        assert ev('pool.map(j=>amp(j,0))')==(expected+1).tolist()
        assert ev('pool.map(j=>raw(j,21))')==[110,108,108,104,0]
        info = snapshot()
        assert info['counts']['source']==count and info['counts']['selected']==5
        assert info['coordinates']['traceUnits']==['Linear','Decimal degrees']
        mapping = info['geometry']['line2D']
        assert mapping['repeats']==mapping['gaps']==mapping['zero']==1
        assert mapping['lines']==(2 if count==8 else 1)
        assert mapping['firstLines'][0]['id']==-7 and mapping['firstLines'][0]['traces']==5
        ev('exportPanel()')
        with page.expect_download() as dl:
            ev('traceMap()')
        with dl.value.path().open() as f:
            rows = list(csv.DictReader(f))
        for row,i in zip(rows,expected,strict=True):
            r = records[i]
            scale = 1/abs(r['scalar']) if r['scalar']<0 else r['scalar']
            assert int(row['Source trace'])==i+1 and row['Line ID']=='-7'
            assert row['Line byte']=='17' and row['Position byte']=='21'
            assert int(row['CDP or trace'])==r['pos']
            assert int(row['Coordinate units'])==r['units']
            np.testing.assert_allclose([float(row['Scaled source X']),float(row['Scaled receiver Y'])],
                                       [r['sx']*scale,r['gy']*scale])
        ev('closeLab()')
        if count>8:
            page.click('#returnWindow')
            wait('!D.region&&!D.preview&&isWindow()')
            assert ev('lineMapping().line===17')
        panel()
        if count==8:
            page.fill('#lineByte2D','')
            page.fill('#posByte2D','17')
            page.click('#apply2D')
            assert ev('lineMapping().line===null && lineMapping().position===17')
            page.click('#view2D')
            assert ev('pool.map(sourceId)')==list(range(1,9))
            panel()
        page.click('#clear2D')
        assert ev('lineMapping()===null')
        ev('closeLab()')
    assert not errors,errors
    browser.close()
    print('SEG-Y and SU line geometry, signed labels, original source IDs and scaled CSV passed.')
