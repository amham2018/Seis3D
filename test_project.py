"""Compare pinned survey evidence offline across formats and repeated filenames."""
import json
from pathlib import Path
import shutil
import struct
import sys
import tempfile

import numpy as np
from openzgy.api import ZgyWriter, UnitDimension
from playwright.sync_api import sync_playwright


def headers(path):
    su = path.suffix == '.su'
    order = '<' if su else '>'
    data = bytearray()
    if not su:
        data.extend(b'C01 UTM ZONE 31N'.ljust(3200)+bytes(400))
        for pos,value in [(3216,2000),(3220,8),(3224,5),(3228,4),(3254,1),(3500,256),(3502,1)]:
            struct.pack_into('>H',data,pos,value)
    for j in range(6):
        h = bytearray(240)
        struct.pack_into(order+'HH',h,114,8,2000)
        struct.pack_into(order+'H',h,88,1 if j<5 or su else 3)
        struct.pack_into(order+'ii',h,188,100+j//3,200+j%3)
        data.extend(h+struct.pack(order+'8f',*range(8)))
    path.write_bytes(data)


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    root = Path(tmp)
    headers(root/'line.su')
    headers(root/'grid.sgy')
    with ZgyWriter(str(root/'depth.zgy'),size=(2,3,8),zunitdim=UnitDimension.length,
                   zunitfactor=1,zstart=300,zinc=4,annotstart=(100,200),annotinc=(1,1)) as z:
        z.write((0,0,0),np.ones((2,3,8),dtype='f4'))
    np.save(root/'cube.npy',np.zeros((601,500,4),dtype='u1'))
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width':1280,'height':900})
    errors = []
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait,ev = page.wait_for_function,page.evaluate
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo')
    before = ev('JSON.stringify([localStorage,sessionStorage])')
    page.focus('#projectList')
    page.keyboard.press('Enter')
    assert page.is_disabled('#saveProject') and ev("document.activeElement.id==='pinCurrent'")
    page.keyboard.press('Escape')

    def load(name):
        page.set_input_files('#file',root/name)
        if name.endswith('.sgy'):
            page.click('#skipSegy')
        wait('name=>D.name===name&&!D.preview',arg=name)

    def pin():
        page.click('#projectList')
        page.click('#pinCurrent')
        page.keyboard.press('Escape')

    load('grid.sgy')
    page.click('#surveyInfo')
    page.click('#pinToProject')
    assert ev("document.activeElement.id==='projectScroll'")
    page.keyboard.press('Escape')
    ev('usePool([1,3])')
    pin()
    page.click('#projectList')
    page.check('#changesOnly')
    assert page.locator('#projectScroll tbody tr:visible th').all_text_contents()==['Selected']
    page.keyboard.press('Escape')
    load('line.su')
    pin()
    load('depth.zgy')
    pin()
    load('cube.npy')
    ev('surveyPanel();indexSource()')
    for key,v in zip(['iy0','iy1','ix0','ix1'],[40,42,15,18]):
        page.fill('#'+key,str(v))
    page.click('#loadRegion')
    wait('D.region&&volume')
    pin()
    page.click('#projectList')
    assert page.inner_text('#projectCount')=='5'
    assert page.locator('#projectScroll thead th').count()==6
    assert 'Coordinate unit codes vary' in page.inner_text('#projectScroll')
    with page.expect_download() as result:
        page.click('#saveProject')
    report = json.loads(result.value.path().read_text())
    assert report['schema']=='seis3d.project.v1'
    assert [e['id'] for e in report['entries']]==[1,2,3,4,5]
    snapshots = [entry['survey'] for entry in report['entries']]
    assert [f['format'] for f in snapshots]==['SEG-Y','SEG-Y','SU','ZGY','NumPy']
    assert [f['counts']['selected'] for f in snapshots]==[6,2,6,6,12]
    assert snapshots[0]['geometry']['inline']==dict(min=100,max=101,distinct=2)
    assert snapshots[0]['coordinates']['measurement']=='Metres'
    assert snapshots[2]['geometry']['mapping'] is None
    assert [f['vertical']['unit'] for f in snapshots]==['ms','ms','ms','m',None]
    assert snapshots[3]['vertical']['end']==328
    assert snapshots[4]['scope']=='Extract' and snapshots[4]['counts']['source']==300500
    assert snapshots[4]['geometry']['crossline']['min']==15
    assert all('values' not in f and 'headers' not in f and 'text' not in f for f in snapshots)
    assert ev("JSON.stringify([localStorage,sessionStorage])")==before
    page.set_viewport_size({'width':390,'height':844})
    assert ev("lab.scrollWidth<=lab.clientWidth+1 && $('projectScroll').scrollWidth>$('projectScroll').clientWidth")
    page.focus('#changesOnly')
    page.keyboard.press('Space')
    assert page.locator('#projectScroll .same:visible').count()==0
    assert page.locator('#projectScroll .diff:visible').count()>0
    page.focus('[data-remove="1"]')
    page.keyboard.press('Enter')
    assert page.is_checked('#changesOnly')
    assert page.inner_text('#projectCount')=='4' and page.locator('[data-remove="2"]').count()==1
    assert ev("D.name==='cube.npy' && D.count===12 && pool.length===12")
    for i in range(2,6):
        page.click(f'[data-remove="{i}"]')
    assert page.is_disabled('#saveProject')
    page.click('#pinCurrent')
    page.reload()
    wait('D.demo')
    assert page.inner_text('#projectCount')=='0'
    assert not errors,errors
    browser.close()
    print('Offline project snapshots, duplicate names, region scope, JSON, keyboard and mobile passed.')
