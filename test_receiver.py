"""Compare receiver selections and whole-file scans with scaled NumPy pairs."""
import csv
from pathlib import Path
import shutil
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright


def fixture(path):
    su = path.suffix == '.su'
    order = '<' if su else '>'
    dtype = np.dtype(dict(names=['line','offset','scalar','gx','gy','unit','ns','dt','samples'],
                          formats=[order+t for t in ['i4','i4','i2','i4','i4','i2','u2','u2','4f4']],
                          offsets=[16,36,70,80,84,88,114,116,240],itemsize=256))
    records = np.zeros(300005,dtype=dtype)
    records['ns'],records['dt']=4,2000
    records['samples'][:,0]=np.arange(1,len(records)+1)
    # Same station on two lines, plus a near miss, unknown and angular units.
    rows=[0,1,2,3,4,5,6,7,299999,300000,300004]
    records['line'][rows]=[-7,-7,8,-7,-7,-7,-7,-7,-7,-7,8]
    records['offset'][rows]=[50,-50,0,0,0,0,0,0,-50,-100,25]
    records['unit'][rows]=[1,1,1,1,0,3,1,1,1,1,1]
    records['scalar'][rows]=[-10,10,0,-100,1,1,1,-100,1,-100,10]
    records['gx'][rows]=[12300,123,1230,123001,1230,1230,0,123000,1230,123000,123]
    records['gy'][rows]=[-4500,-45,-450,-45000,-450,-450,-450,-45001,-450,-45000,-45]
    with path.open('wb') as f:
        if not su:
            h=bytearray(b'C01 RECEIVER'.ljust(3200)+bytes(400))
            for pos,value in [(3216,2000),(3220,4),(3224,5),(3228,6),(3254,1),(3500,256),(3502,1)]:
                h[pos:pos+2]=value.to_bytes(2,'big')
            f.write(h)
        records.tofile(f)
    scalar=records['scalar'].astype(float)
    scale=np.where(scalar<0,1/np.maximum(-scalar,1),np.maximum(scalar,1))
    valid=(records['unit']==1)&(records['gx']*scale==1230)&(records['gy']*scale==-450)
    def expected(line=None,limit=len(records)):
        ids=np.flatnonzero(valid[:limit] if line is None else valid[:limit]&(records['line'][:limit]==line))
        return (ids[np.argsort(records['offset'][ids],kind='stable')]+1).tolist()
    return expected


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    ev,wait=page.evaluate,page.wait_for_function
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo')

    def receiver(x=1230):
        ev('surveyPanel()')
        page.select_option('#gatherKey','2')
        assert ev("[num('receiverX'),num('receiverY')]")==[x,-450]

    for suffix in ['sgy','su']:
        path=Path(tmp)/('receivers.'+suffix)
        expected=fixture(path)
        page.set_input_files('#file',path)
        if suffix=='sgy':
            page.click('#skipSegy')
        wait('name=>D.name===name&&!D.preview&&isWindow()',arg=path.name)
        receiver()
        page.set_viewport_size(dict(width=390,height=844))
        assert ev('lab.scrollWidth<=lab.clientWidth+1')
        page.set_viewport_size(dict(width=1280,height=720))
        assert '299991 zero pairs / 2 non-linear' in page.inner_text('#receiverStatus')
        page.fill('#receiverX','0')
        page.fill('#receiverY','0')
        page.click('#inspectGather')
        assert 'zero pair' in page.inner_text('#warning')
        page.fill('#receiverY','-450')
        page.click('#inspectGather')
        assert ev('pool.map(sourceId)')==[7] and ev('sourceId(trace)')==7
        receiver(0)
        page.fill('#receiverX','1230.001')
        page.click('#inspectGather')
        assert 'No matching receiver' in page.inner_text('#warning') and ev('pool.map(sourceId)')==[7]
        page.fill('#receiverX','1230')
        page.fill('#lineValue','-7')
        for byte in [37,68,81,88]:
            page.fill('#lineWord',str(byte))
            page.click('#inspectGather')
            assert 'line byte' in page.inner_text('#warning')
        page.fill('#lineWord','17')
        page.click('#inspectGather')
        assert ev('pool.map(sourceId)')==expected(-7,300000)
        receiver()
        page.click('#searchGather')
        wait('D.region&&D.count===6')
        assert ev('pool.map(sourceId)')==expected()
        assert ev('pool.map(j=>amp(j,0))')==expected()
        assert ev('D.receiverQC')==dict(checked=300005,zero=299994,units=2)
        receiver()
        page.fill('#lineWord','17')
        page.fill('#lineValue','-7')
        page.click('#searchGather')
        wait('D.region&&D.count===4')
        assert ev('pool.map(sourceId)')==expected(-7)
        assert ev('D.receiverQC')==dict(checked=9,zero=0,units=2)
        assert ev('pool.map(j=>val(j,5))')==[-100,-50,-50,50]
        ev('exportPanel()')
        with page.expect_download() as dl:
            ev('traceMap()')
        with dl.value.path().open() as f:
            rows=list(csv.DictReader(f))
        assert [int(r['Source trace']) for r in rows]==expected(-7)
        assert [int(r['Signed offset']) for r in rows]==[-100,-50,-50,50]
        assert all(float(r['Scaled receiver X'])==1230 and float(r['Scaled receiver Y'])==-450 for r in rows)
        assert ev('sourceId(trace)')==300001
        label=rows[0]['Selection filter']
        assert 'Receiver XY 1230 / -450 (linear) / Line byte 17 = -7' in label
        with page.expect_download() as dl:
            ev("exportData('sgy')")
        out=dl.value.path().read_bytes()
        cards=''.join(out[j+4:j+80].decode() for j in range(0,3200,80))
        assert 'SOURCE FILTER '+label in cards and len(out)==3600+4*256
        ev('closeLab()')
        ev("switchTab(4);mapTools();$('points').value=1;binMap()")
        page.click('#foldNext')
        assert 'Source IDs 300001, 2, 300000, 1' in page.inner_text('#foldReadout')
        page.click('#foldInspect')
        assert ev('pool.map(sourceId)')==expected(-7)
        page.click('#returnWindow')
        wait('isWindow()&&!D.region&&!D.preview')
        print(suffix,expected(),expected(-7),'passed',flush=True)
    assert not errors,errors
    browser.close()
