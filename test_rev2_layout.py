"""SEG-Y revisions 2.0 and 2.1, SEG Binary File Header table, one-based byte positions."""
import json
from pathlib import Path
import shutil
import struct
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright


def fixture(path, order='>', minor=1, count=6, declared=6, ext=1, position=6800,
            marker=0x01020304, extra=0, trailer=0, trim=0):
    header = bytearray(b'C01 REVISION CHECK'.ljust(3200)+bytes(400)+b'EXTENDED'.ljust(3200))
    for byte, kind, value in [
        (3217,'H',2000),(3221,'H',4),(3225,'H',5),(3229,'H',4),(3297,'I',marker),
        (3501,'B',2),(3502,'B',minor),(3503,'H',1),(3505,'h',ext),
        (3507,'H' if minor else 'I',extra),(3513,'Q',declared),(3521,'Q',position),(3529,'i',trailer)
    ]:
        struct.pack_into(order+kind,header,byte-1,value)
    if minor:
        struct.pack_into(order+'H',header,3508,26)
    dtype = np.dtype(dict(names=['shot','channel','ns','dt','il','xl','samples'],
                          formats=[order+k for k in ['i4','i4','u2','u2','i4','i4','4f4']],
                          offsets=[8,12,114,116,188,192,240],itemsize=256))
    records = np.zeros(count,dtype=dtype)
    ids = np.arange(count)
    records['shot'][[1,count-1]] = 77
    records['channel'][[1,count-1]] = [1,2]
    records['ns'],records['dt'] = 4,2000
    records['il'],records['xl'] = 100+ids//6,200+ids%6
    records['samples'] = ids[:,None]*4+np.arange(4)
    with path.open('wb') as out:
        out.write(header)
        records.tofile(out)
        if trim:
            out.truncate(out.tell()-trim)


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    root = Path(folder)
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    t = browser.new_page()
    errors = []
    t.on('pageerror',lambda e: errors.append(str(e)))
    t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    ev,wait = t.evaluate,t.wait_for_function
    wait('D.demo')

    def load(name, **kwargs):
        path = root/(name+'.sgy')
        fixture(path,**kwargs)
        t.set_input_files('#file',path)
        t.wait_for_selector('#readSegy:enabled')
        assert 'Declared traces' in t.inner_text('#layoutInfo')
        t.click('#readSegy')
        wait('name=>D.name===name&&!D.preview',arg=path.name)

    def snapshot():
        t.click('#surveyInfo')
        with t.expect_download() as dl:
            t.click('#saveFacts')
        facts = json.loads(dl.value.path().read_text())
        ev('closeLab()')
        return facts

    for minor in (0,1):
        for order in ('<','>'):
            load(str(minor)+('le' if order=='<' else 'be'),order=order,minor=minor,
                 ext=2 if minor else 1,position=6800 if minor else 0)
            np.testing.assert_array_equal(ev('Array.from(D.values)'),np.arange(24))
            info = snapshot()['segy']
            assert info['countStatus']=='Match' and info['effectiveOffset']==6800
            assert info['surveyType']==(26 if minor else None)
            assert bool(info['notices'])==bool(minor)
            assert info['marker']==('04030201' if order=='<' else '01020304')
    load('unknown',declared=0,marker=0,ext=-1)
    assert snapshot()['segy']['countStatus']=='Unknown'
    # Two variable traces occupy exactly three nominal fixed records.
    path = root/'variable.sgy'
    fixture(path,declared=2)
    buf = bytearray(path.read_bytes()[:6800])
    struct.pack_into('>H',buf,3502,0)
    for n in [32,40]:
        h = bytearray(240)
        struct.pack_into('>HH',h,114,n,2000)
        buf.extend(h+np.arange(n,dtype='>f4').tobytes())
    path.write_bytes(buf)
    t.set_input_files('#file',path)
    t.click('#readSegy')
    wait("D.name==='variable.sgy'&&!D.preview")
    assert ev('D.variable && D.count===2 && amp(1,39)===39')
    assert snapshot()['segy']['countStatus']=='Match'
    load('exact',declared=2**64-1)
    facts = snapshot()
    assert facts['segy']['declaredTraces']==str(2**64-1)
    assert facts['segy']['countStatus']=='Mismatch' and facts['flags']
    load('short',trim=256)
    assert 'Trace count mismatch' in t.inner_text('#status')
    ev('surveyPanel()')
    assert 'file layout gives 5' in t.inner_text('#importReview')
    ev('closeLab()')
    for name,message,opts in [
        ('pair','Pair-swapped',dict(marker=0x02010403)),('bad','Unknown SEG-Y',dict(marker=17)),
        ('offset','Invalid first trace',dict(position=6801)),('overflow','Invalid first trace',dict(position=2**63)),
        ('extra','Extra trace',dict(extra=1)),('old','Extra trace',dict(minor=0,extra=1)),
        ('trailer','trailers',dict(trailer=-1)),('partial','Fixed-length',dict(trim=1))
    ]:
        path = root/(name+'.sgy')
        fixture(path,**opts)
        t.set_input_files('#file',path)
        t.click('#skipSegy')
        wait("msg=>$('note').textContent.includes(msg)",arg=message)
        assert ev("D.name==='short.sgy'")
    total = 300006
    load('large',order='<',count=total,declared=total)
    assert snapshot()['counts']['loaded']==300000
    ev('jump(1)')
    wait('D.offset===300000&&!D.preview')
    np.testing.assert_array_equal(ev('Array.from(D.values)'),np.arange(1200000,total*4))
    assert snapshot()['segy']['countStatus']=='Match'
    ev('surveyPanel()')
    t.check('#stacked')
    t.click('#indexBtn')
    t.wait_for_selector('#loadRegion')
    for key,value in zip(['iy0','iy1','ix0','ix1'],[101,102,202,203]):
        t.fill('#'+key,str(value))
    t.click('#loadRegion')
    wait('D.region&&volume')
    assert ev('pool.map(sourceId)')==[9,10,15,16]
    assert snapshot()['segy']['countStatus']=='Match'
    ev('surveyPanel();returnSource()')
    wait('!D.region&&!D.preview&&isWindow()')
    assert ev('D.start===6800 && D.little && D.gridConfirmed && D.offset===0')
    ev('surveyPanel()')
    t.fill('#gatherId','77')
    t.click('#searchGather')
    wait('D.region&&D.count===2')
    assert ev('pool.map(sourceId)')==[2,total]
    assert ev('amp(1,3)')==total*4-1
    assert snapshot()['segy']['countStatus']=='Match'
    assert not errors,errors
    browser.close()
    print('SEG-Y 2.0/2.1 layout, counts, offsets, windows, region and gather passed.')
