"""Reference azimuth, scope and fold checks on mixed acquisition geometry."""
import csv
from pathlib import Path
import shutil
import struct
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright


def fixture(path):
    su = path.suffix == '.su'
    order = '<' if su else '>'
    data = bytearray()
    if not su:
        data.extend(b'C01 SECTOR'.ljust(3200)+bytes(400))
        for p,v in [(3216,2000),(3220,8),(3224,5),(3228,5),(3254,1),(3500,256),(3502,1)]:
            struct.pack_into('>H',data,p,v)
    vectors=np.array([(0,10),(10,10),(10,0),(10,-10),(0,-10),(-10,-10),(-10,0),(-10,10),
                      (0,20),(0,0),(1,10),(0,10),(0,10),(0,10),(0,10)])
    for j,(dx,dy) in enumerate(vectors):
        h=bytearray(240)
        scalar=[-10,10,0,1][j%4]
        factor=-scalar if scalar<0 else 1/(scalar or 1)
        xy=np.array([100,200,100+dx,200+dy])
        if j==10:
            xy[:2]=0
        if j==11:
            xy[2:]=0
        struct.pack_into(order+'i',h,16,0 if j==14 else -7)
        struct.pack_into(order+'i',h,36,20 if j==8 else (-10 if j%2 else 10))
        struct.pack_into(order+'h',h,70,scalar)
        struct.pack_into(order+'4i',h,72,*(xy*factor).astype(int))
        struct.pack_into(order+'h',h,88,{12:3,13:0}.get(j,1))
        struct.pack_into(order+'HH',h,114,8,2000)
        data.extend(h+struct.pack(order+'8f',*[j+1]*8))
    path.write_bytes(data)
    return vectors


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page()
    ev,wait=page.evaluate,page.wait_for_function
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo')

    def measure(**fields):
        for key,value in fields.items():
            page.fill('#'+key,str(value))
        page.click('#sectorRun')

    def rows():
        with page.expect_download() as dl:
            page.click('#sectorCSV')
        with dl.value.path().open() as f:
            return list(csv.DictReader(f))

    for suffix in ('sgy','su'):
        path=Path(folder)/('line.'+suffix)
        vectors=fixture(path)
        page.set_input_files('#file',path)
        if suffix=='sgy':
            page.click('#skipSegy')
        wait('name=>D.name===name&&!D.preview',arg=path.name)
        ev('qc()')
        page.click('#sectorQC')
        assert '10 matched of 15' in page.inner_text('#sectorCount')
        assert ev('pool.slice(9,14).every(j=>Number.isNaN(val(j,27)))')
        measure(sectorWord=71,sectorLine=-7)
        assert 'line ID' in page.inner_text('#warning')
        measure(sectorWord=17,offsetMin=10,offsetMax=20,azStart=315,azEnd=45)
        report=rows()
        assert len(report)==14
        assert [int(r['Source trace']) for r in report if r['Status']=='Matched']==[1,8]
        assert [r['Status'] for r in report[8:]]==['Outside offset','Coincident stations',
            'Missing XY','Missing XY','Nonlinear or unset units','Nonlinear or unset units']
        assert all(not r['Grid azimuth deg'] for r in report[9:])
        v=vectors[:9]
        np.testing.assert_allclose([float(r['Grid azimuth deg']) for r in report[:9]],
                                   np.degrees(np.arctan2(v[:,0],v[:,1]))%360,atol=1e-10)
        np.testing.assert_allclose([float(r['XY distance']) for r in report[:9]],np.linalg.norm(v,axis=1))
        page.select_option('#offsetBasis','1')
        assert not page.locator('#sectorCSV').count()
        measure(offsetMax=14,azStart=0,azEnd=360)
        assert [int(r['Source trace']) for r in rows() if r['Status']=='Matched']==[1,3,5,7]
        page.set_viewport_size(dict(width=390,height=844))
        assert ev('lab.scrollWidth<=lab.clientWidth+1')
        page.press('[data-sector="3"]','Enter')
        assert '1 matched of 14' in page.inner_text('#sectorCount')
        page.click('#sectorInspect')
        assert ev('[tab,sectionType,sourceId(trace),pool.map(sourceId)]')==[1,3,3,[3]]
        ev('qc()')
        page.click('#sectorQC')
        assert '1 matched of 1' in page.inner_text('#sectorCount')
        measure(azStart=90,azEnd=90)
        assert not page.locator('#sectorInspect').count()
        ev("closeLab();chooseAll();switchTab(4);mapTools();$('points').value=3;binMap()")
        assert 'excluded XY 4' in page.inner_text('#mapResult')
        with page.expect_download() as dl:
            page.click('#foldCSV')
        with dl.value.path().open() as f:
            assert sum(int(row['Fold']) for row in csv.DictReader(f))==11
        ev('closeLab()')
        page.set_viewport_size(dict(width=1280,height=720))
        print(suffix,'sector, geometry exclusions, selection and fold passed')
    assert not errors,errors
    browser.close()
