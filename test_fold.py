"""Check linked fold cells against independent decimal bin assignments."""
from collections import defaultdict
import csv
from decimal import Decimal, ROUND_FLOOR
from pathlib import Path
import shutil
import struct
import sys
import tempfile
from playwright.sync_api import sync_playwright


def fixture(path):
    su=path.suffix=='.su'
    order='<' if su else '>'
    data=bytearray()
    if not su:
        data.extend(b'C01 FOLD'.ljust(3200)+bytes(400))
        for p,v in [(3216,2000),(3220,8),(3224,5),(3228,5),(3254,1),(3500,256),(3502,1)]:
            struct.pack_into('>H',data,p,v)
    # Coordinates in tenths. Midpoints include exact and half-step boundaries.
    pairs=[(2,-2,4,-2),(3,-3,3,-1),(3,-2,3,-2),(1,-3,0,-3),
           (-2,-4,-2,-2),(0,0,1,1),(1,1,2,2),(100000,3,100002,3)]
    ref=defaultdict(list)
    for i,(sx,sy,gx,gy) in enumerate(pairs):
        h=bytearray(240)
        struct.pack_into(order+'i',h,36,[-40,10,70,0,-25,0,1,100][i])
        struct.pack_into(order+'h',h,70,-10)
        struct.pack_into(order+'4i',h,72,sx,sy,gx,gy)
        struct.pack_into(order+'h',h,88,3 if i==6 else 1)
        struct.pack_into(order+'HH',h,114,8,2000)
        data.extend(h+struct.pack(order+'8f',*[i+1]*8))
        if i not in (5,6):
            cell=tuple(int(((Decimal(v)/20-Decimal(origin))/Decimal('.1')).to_integral_value(rounding=ROUND_FLOOR))
                       for v,origin in [(sx+gx,'.1'),(sy+gy,'-.2')])
            ref[cell].append(i+1)
    path.write_bytes(data)
    return ref


with tempfile.TemporaryDirectory() as temp,sync_playwright() as p:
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

    def read(button):
        with page.expect_download() as dl:
            page.click(button)
        with dl.value.path().open() as f:
            return list(csv.DictReader(f))

    def key(row):
        return int(row['Index X']),int(row['Index Y'])

    for suffix in ['sgy','su']:
        path=Path(temp)/('fold.'+suffix)
        ref=fixture(path)
        page.set_input_files('#file',path)
        if suffix=='sgy':
            page.click('#skipSegy')
        wait('name=>D.name===name&&!D.preview',arg=path.name)
        ev('switchTab(4);mapTools()')
        page.select_option('#points','3')
        for name,value in [('originX','0.1'),('originY','-0.2'),('cell','0.1')]:
            page.fill('#'+name,value)
        page.click('#computeFold')
        assert 'excluded XY 2' in page.inner_text('#mapResult')
        cells={key(r):r for r in read('#foldCSV')}
        assert set(cells)==set(ref),cells
        for k,row in cells.items():
            assert int(row['Fold'])==len(ref[k])
            assert Decimal(row['Lower X'])==Decimal('.1')*(1+k[0])
            assert Decimal(row['CenterX'])==Decimal(row['Lower X'])+Decimal('.05')
            assert Decimal(row['CenterY'])==Decimal(row['Lower Y'])+Decimal('.05')
            assert Decimal(row['Upper Y'])==Decimal('.1')*(k[1]-1)
        row=cells[2,0]
        assert [int(row[k]) for k in ('MinAbsOffset','MaxAbsOffset','Occupied sectors','Valid directions')]==[10,70,2,2]
        actual=defaultdict(list)
        for r in read('#foldMembers'):
            actual[key(r)].append(int(r['Source trace']))
        assert actual==ref
        page.select_option('#foldLayer','1')
        assert 'grouped' in page.inner_text('#foldScale')
        box=page.locator('#foldMap').bounding_box()
        def click_marker():
            page.locator('#foldMap').click(position=dict(x=box['width']*15/600,y=box['height']*153/300))
        click_marker()
        first=page.inner_text('#foldReadout')
        click_marker()
        assert 'Marker' in first and page.inner_text('#foldReadout')!=first
        page.fill('#foldX','999')
        page.press('#foldFind','Enter')
        assert page.is_disabled('#foldInspect')
        page.fill('#foldX','2')
        page.fill('#foldY','0')
        page.press('#foldFind','Enter')
        assert 'Source IDs 1, 2, 3' in page.inner_text('#foldReadout')
        page.set_viewport_size(dict(width=390,height=844))
        assert ev('lab.scrollWidth<=lab.clientWidth+1')
        page.press('#foldInspect','Enter')
        assert ev('[tab,sectionType,pool.map(sourceId),sourceId(trace)]')==[1,3,[1,2,3],1]
        ev("switchTab(4);mapTools();$('points').value=3;binMap()")
        page.locator('#foldMap').click(position=dict(x=page.locator('#foldMap').bounding_box()['width']/2,
                                                     y=page.locator('#foldMap').bounding_box()['height']/2))
        assert 'Source IDs 1, 2, 3' in page.inner_text('#foldReadout')
        page.press('#foldNext','Enter')
        assert 'Fold 3' in page.inner_text('#foldReadout')
        page.fill('#cell','0')
        assert not page.locator('#foldInspect').count()
        page.click('#computeFold')
        assert 'positive' in page.inner_text('#warning')
        ev('closeLab()')
        page.set_viewport_size(dict(width=1280,height=720))
        print(suffix,'decimal fold boundaries, cells, direction and membership passed')
    assert not errors,errors
    browser.close()
