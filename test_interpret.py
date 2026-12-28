"""Exercise scan, large-file extraction, comparison and horizon round trips."""
import json
import sys
import shutil
import tempfile
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/'

def make_file(path, ny, nx, reverse=False, custom=False, conflict=False):
    header=bytearray(b'C01 EPSG:32631'.ljust(3200)+bytes(400))
    for p,value in [(3216,2000),(3220,8),(3224,5),(3228,4),(3500,256),(3502,1)]:
        header[p:p+2]=value.to_bytes(2,'big')
    records=np.zeros((ny*nx,272),np.uint8)
    positions=np.arange(ny*nx)
    if reverse:
        positions=positions[::-1]
    def word(p,values,kind='>i4'):
        values=np.broadcast_to(values,(ny*nx,)).astype(kind)
        records[:,p:p+values.itemsize]=values.view(np.uint8).reshape(len(positions),-1)
    word(8 if custom else 188,positions//nx+100)
    word(20 if custom else 192,positions%nx+900)
    word(114,462 if conflict else 8,'>u2')
    word(116,2000,'>u2')
    for i in range(8):
        word(240+i*4,positions+i,'>f4')
    with path.open('wb') as out:
        out.write(header)
        records.tofile(out)

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
    root=Path(tmp)
    b=p.chromium.launch(executable_path=shutil.which('chromium'))
    t=b.new_page(viewport={'width':1280,'height':860})
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.goto(URL)
    ev=t.evaluate
    t.wait_for_function('D.demo')
    def load(name):
        t.set_input_files('#file',root/name)
        if name.endswith(".sgy"): t.click("#skipSegy")
        t.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
    make_file(root/'base.sgy',5,6,conflict=True)
    make_file(root/'reverse.sgy',5,6,reverse=True)
    load('base.sgy')
    assert ev('volume&&D.lengthConflicts===30')
    t.get_by_text('Compare',exact=True).click()
    t.set_input_files('#refFile',root/'reverse.sgy')
    t.check('#confirmAlignment')
    t.click('#loadReference')
    t.wait_for_selector('#scores')
    assert ev('reference.indices[0]===29&&refValue(8,4)===12')
    assert t.locator('#scores em').first.inner_text()=='0'
    t.get_by_text('A − B',exact=True).click()
    assert ev("viewValue(7,4,1,2)===0")
    ev("detachReference();axesPanel()")
    t.fill('#vDepth','1500')
    t.click('#lab .primary')
    assert ev('verticalValue(4)===6')
    ev('pickHorizon(at(0,A),1);pickHorizon(at(5,A),6);horizonPanel()')
    t.get_by_text('Fill between picks').click()
    assert ev('picks[at(2,A)]===3')
    ev('horizonPanel()')
    with t.expect_download() as result:
        t.get_by_text('Export all CSV').click()
    result.value.save_as(root/'picks.csv')
    ev('clearCurrent()')
    t.set_input_files('#hFile',root/'picks.csv')
    t.wait_for_function('picks[at(2,A)]===3')
    ev('horizonMap()')
    assert ev('tab===4&&field===31')
    ev('sectionType=2;switchTab(1);velocityPanel();beginRuler();H.setInt32(36,0);H.setInt32(276,12);velocityPoint(0,1);velocityPoint(1,4)')
    assert ev('ruler.velocity===2000')
    make_file(root/'custom.sgy',4,6,custom=True)
    load('custom.sgy')
    assert not ev('volume')
    ev('surveyPanel()')
    t.fill('#ilbyte','9')
    t.fill('#xlbyte','21')
    t.check('#stacked')
    ev('mapGeometry()')
    assert ev('volume&&Y[0]===100&&X[5]===905')
    print('Header conflicts, depth, alignment, interpolation, CSV and mapping passed')
    make_file(root/'big.sgy',600,501,reverse=True)
    load('big.sgy')
    assert ev('isWindow()&&volume')
    def snapshot():
        t.click('#surveyInfo')
        with t.expect_download() as dl:
            t.click('#saveFacts')
        facts=json.loads(dl.value.path().read_text())
        ev('closeLab()')
        return facts
    facts=snapshot()
    assert facts['scope']=='Window' and facts['sourceRange']==[1,300000]
    assert facts['counts']['source']==300600 and facts['flags']
    assert facts['coordinates']['crsHints']==['EPSG:32631']
    ev('surveyPanel()')
    t.check('#stacked')
    t.click('#indexBtn')
    t.wait_for_selector('#loadRegion')
    for field,v in [('iy0',100),('iy1',103),('ix0',900),('ix1',906)]:
        t.fill('#'+field,str(v))
    t.click('#loadRegion')
    t.wait_for_function('D.region&&volume')
    assert ev('D.count===28&&amp(at(0,0),0)===0&&amp(at(6,3),1)===1510')
    facts=snapshot()
    assert facts['scope']=='Extract' and facts['sourceRange'] is None
    assert facts['counts']==dict(source=300600,loaded=28,selected=28)
    ev('surveyPanel()')
    assert t.is_visible('#loadRegion')
    ev('closeLab()')
    data=np.lib.format.open_memmap(root/'big.npy',mode='w+',dtype='uint8',shape=(600,501,8))
    data[550,410,2]=101
    data.flush()
    del data
    load('big.npy')
    ev('surveyPanel();indexSource()')
    for field,v in [('iy0',550),('iy1',553),('ix0',410),('ix1',420)]:
        t.fill('#'+field,str(v))
    t.click('#loadRegion')
    t.wait_for_function('D.region&&volume')
    assert ev('D.count===44&&Y[0]===550&&X[0]===410&&amp(at(0,0),2)===101')
    print('NumPy region coordinates and amplitudes passed')
    assert not errors,errors
    print('Reverse-order 300,600-trace indexed region passed')
    b.close()
