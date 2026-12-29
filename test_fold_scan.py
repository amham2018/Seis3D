"""Original-file coverage and cell extraction across a 300,000-record boundary."""
import csv
from decimal import Decimal, ROUND_FLOOR
from pathlib import Path
import shutil
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright


def fixture(path):
    su = path.suffix == '.su'
    order = '<' if su else '>'
    dtype = np.dtype(dict(names=['offset','scalar','sx','sy','gx','gy','unit','ns','dt','samples'],
                          formats=[order+t for t in ['i4','i2','i4','i4','i4','i4','i2','u2','u2','4f4']],
                          offsets=[36,70,72,76,80,84,88,114,116,240],itemsize=256))
    records = np.zeros(300009,dtype=dtype)
    records['ns'],records['dt'],records['unit'],records['scalar']=4,2000,1,-10
    records['sx']=np.arange(len(records))+100
    records['gx']=-records['sx']
    records['samples'][:,0]=np.arange(len(records))+1
    special=[1,299999,300000,300008]
    deltas=np.array([(0,10),(10,0),(0,-10),(0,0)])
    for j,(x,y) in zip(special,deltas,strict=True):
        records['sx'][j],records['sy'][j]=-2-x,3-y
        records['gx'][j],records['gy'][j]=-2+x,3+y
    records['offset'][special]=[90,-15,-10,0]
    records['unit'][3]=3
    records['gx'][300003]=0
    with path.open('wb') as f:
        if not su:
            h=bytearray(b'C01 COVERAGE'.ljust(3200)+bytes(400))
            for pos,value in [(3216,2000),(3220,4),(3224,5),(3228,5),(3254,1),(3500,256),(3502,1)]:
                h[pos:pos+2]=value.to_bytes(2,'big')
            f.write(h)
        records.tofile(f)
    ids=np.flatnonzero((records['sx']+records['gx']==-4)&(records['sy']+records['gy']==6))
    cell=tuple(int(((Decimal(v)-Decimal(o))/Decimal('0.1')).to_integral_value(rounding=ROUND_FLOOR))
               for v,o in [('-0.2','0.1'),('0.3','-0.1')])
    a=np.degrees(np.arctan2(deltas[:3,0],deltas[:3,1]))%360
    return (ids+1).tolist(),cell,len(np.unique(a//30))


with tempfile.TemporaryDirectory() as folder,sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev,wait=page.evaluate,page.wait_for_function
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo')

    # Navigation must preserve integers beyond 32 bits and descending Y order.
    points = [(2**45, -3), (-7, 1), (8, 1), (-2**46, -3), (0, 9)]
    ordered = sorted(points, key=lambda xy: (-xy[1], xy[0]))
    result = ev("""points=>{
        const bins=new Map()
        points.forEach((pair,i)=>addFold(bins,pair,2**35+i,2**31,330))
        const cells=packedFoldCells(packFold(bins))
        return [[...cells].map(v=>[v.x,v.y]),points.map(([x,y])=>{
            const v=cells.find(x,y)
            return [v.i,v.first,v.last,v.far,v.mask]
        }),!!cells.find(0,0),!!cells.find(8.5,1)]
    }""", points)
    assert result == [[list(pair) for pair in ordered],
                      [[ordered.index(pair), 2**35+i, 2**35+i, 2**31, 2048]
                       for i, pair in enumerate(points)], False, False]

    def grid():
        ev('switchTab(4);mapTools()')
        for k,v in [('originX','0.1'),('originY','-0.1'),('cell','0.1')]:
            page.fill('#'+k,v)
        page.select_option('#points','3')

    def find(pair):
        for k,v in zip(['foldX','foldY'],pair):
            page.fill('#'+k,str(v))
        page.press('#foldFind','Enter')
        assert not page.is_disabled('#foldInspect'),page.inner_text('#mapResult')

    for suffix in ['sgy','su']:
        path=Path(folder)/('survey.'+suffix)
        ids,cell,sectors=fixture(path)
        page.set_input_files('#file',path)
        if suffix=='sgy':
            page.click('#skipSegy')
        wait('name=>D.name===name&&isWindow()',arg=path.name)
        if suffix=='su':
            ev('jump(1)')
            wait('D.offset===300000&&!D.preview')
        ev("usePool([1,0],'prior selection')")
        grid()
        before=ev('[D.offset,pool.map(sourceId),gatherSelection]')
        ev("$('scanFold').click();$('cancelFold').click()")
        assert 'cancelled' in page.inner_text('#mapResult')
        assert not page.is_disabled('#scanFold')
        assert ev('[D.offset,pool.map(sourceId),gatherSelection]')==before
        if suffix=='sgy':
            page.select_option('#points','0')
            page.click('#scanFold')
            wait("!$('scanFold').disabled")
            assert '300,000 occupied' in page.inner_text('#mapResult'),page.inner_text('#mapResult')
            assert not page.locator('#foldCSV').count()
            page.select_option('#points','3')
        page.click('#scanFold')
        wait("!$('scanFold').disabled")
        assert 'Original file' in page.inner_text('#mapResult'),page.inner_text('#mapResult')
        assert ev('[D.offset,pool.map(sourceId),gatherSelection]')==before
        assert not page.locator('#foldMembers').count()
        with page.expect_download() as dl:
            page.click('#foldCSV')
        with dl.value.path().open() as f:
            rows={(int(r['Index X']),int(r['Index Y'])):r for r in csv.DictReader(f)}
        assert set(rows)=={cell,(-1,1)}
        assert sum(int(r['Fold']) for r in rows.values())==300007
        row=rows[cell]
        assert row['Selection filter']=='' and row['Excluded XY']=='2'
        assert [int(row[k]) for k in ('Fold','MinAbsOffset','MaxAbsOffset','Occupied sectors','Valid directions',
                                        'First source ID','Last source ID')]==[4,0,90,sectors,3,ids[0],ids[-1]]
        if suffix=='sgy':
            find((-1,1))
            page.click('#foldInspect')
            wait("document.getElementById('gatherProgress')?.textContent.includes('exceeds')")
            assert ev('[D.offset,pool.map(sourceId),gatherSelection]')==before
            ev('closeLab()')
            grid()
            page.click('#scanFold')
            wait("!$('scanFold').disabled")
        find(cell)
        page.click('#foldInspect')
        wait('D.foldExtract&&D.count===4')
        assert ev('pool.map(sourceId)')==ids
        assert ev('pool.map(j=>amp(j,0))')==ids
        assert ev("tab===1&&sectionType===3&&D.sourceTotal===300009")
        grid()
        page.click('#computeFold')
        find(cell)
        assert 'Fold 4' in page.inner_text('#foldReadout')
        ev('closeLab()')
        page.click('#returnWindow')
        wait('offset=>isWindow()&&D.offset===offset',arg=before[0])
        print(suffix,ids,'full coverage passed',flush=True)
    assert not errors,errors
    browser.close()
