"""Read exported ZIPs independently, then reopen their contents as surveys."""
import io
import json
from pathlib import Path
import shutil
import struct
import sys
import tempfile
from zipfile import ZipFile

import numpy as np
from playwright.sync_api import sync_playwright


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    root = Path(folder)
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    errors, downloads = [], []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('download',lambda d: downloads.append(d))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait, ev = page.wait_for_function, page.evaluate
    wait('D.demo')

    def load(name, pair=False):
        files = [root/name]
        if pair:
            files.append(root/(name+'.json'))
        page.set_input_files('#file',files)
        if name.endswith('.sgy'):
            page.click('#skipSegy')
        wait('name=>D.name===name&&!D.preview',arg=name)

    def check(expected, il, xl, vertical, start):
        ev('exportPanel()')
        page.fill('#begin',str(start))
        page.fill('#end',str(start+expected.shape[-1]-1))
        page.fill('#exportDt','999')
        with page.expect_download() as download:
            page.click('#savePair')
        assert ' × '.join(map(str,expected.shape)) in page.inner_text('#pairDetails')
        with ZipFile(download.value.path()) as archive:
            assert archive.namelist()==['survey.npy','survey.npy.json']
            assert archive.testzip() is None
            values = np.load(io.BytesIO(archive.read('survey.npy')),allow_pickle=False)
            np.testing.assert_array_equal(values,expected)
            meta = json.loads(archive.read('survey.npy.json'))
            assert meta==dict(schema='seis3d.axes.v1',shape=list(expected.shape),
                              inline=il,crossline=xl,vertical=vertical),meta
            archive.extractall(root)
        ev('closeLab()')
        load('survey.npy',True)
        assert ev('[val(0,20),val(0,21),verticalValue(0)]')==[il[0],xl[0],vertical[0]]
        assert ev('[val(D.count-1,20),val(D.count-1,21),verticalValue(D.n-1)]')==[
            il[0]+(expected.shape[0]-1)*il[1] if expected.ndim==3 else il[0],
            xl[0]+(expected.shape[-2]-1)*xl[1],vertical[0]+(expected.shape[-1]-1)*vertical[1]]
        assert ev('amp(D.count-1,D.n-1)')==expected.flat[-1]

    def reject(text):
        count = len(downloads)
        ev('exportPanel()')
        page.click('#savePair')
        assert text in page.inner_text('#warning'),page.inner_text('#warning')
        assert len(downloads)==count
        ev('closeLab()')

    cube = np.arange(10*61*2200,dtype='f4').reshape(10,61,2200)
    np.save(root/'depth.npy',cube)
    axes = dict(schema='seis3d.axes.v1',shape=cube.shape,inline=[500,-2],
                crossline=[1000,-3],vertical=[20,2.5,'m'])
    (root/'depth.npy.json').write_text(json.dumps(axes))
    load('depth.npy')
    reject('uniform')
    load('depth.npy',True)
    wait('D.depthStep===2.5 && !D.preview')
    for ids in [[1,0],[1,1],[1,2,4],[0,1,61,64]]:
        ev('ids=>usePool(ids)',ids)
        reject('order' if len(ids)==2 else 'Irregular')
    ids = np.arange(610).reshape(10,61)[1:,2:60].ravel()
    ev('ids=>usePool(ids)',ids.tolist())
    check(cube[1:,2:60,4:2104],[498,-2],[994,-3],[30,2.5,'m'],4)

    line = np.arange(6*16,dtype='>f4').reshape(6,16)
    buf = bytearray(b'C01 LINE'.ljust(3200)+bytes(400))
    for pos,v in [(3216,2000),(3220,16),(3224,5),(3228,4),(3500,256),(3502,1)]:
        struct.pack_into('>H',buf,pos,v)
    for i,row in enumerate(line):
        header = bytearray(240)
        struct.pack_into('>h4xHH',header,108,-12,16,2000)
        struct.pack_into('>ii',header,188,50,100+i*2)
        buf.extend(header+row.tobytes())
    (root/'line.sgy').write_bytes(buf)
    load('line.sgy')
    ev('usePool([1,3,5])')
    check(line[1::2,2:11],[50,1],[102,4],[-8,2,'ms'],2)
    struct.pack_into('>H',buf,3600+304+116,4000)
    (root/'mixed.sgy').write_bytes(buf)
    load('mixed.sgy')
    reject('uniform')
    struct.pack_into('>H',buf,3216,0)
    (root/'override.sgy').write_bytes(buf)
    page.set_input_files('#file',root/'override.sgy')
    page.click('#segySettings summary')
    page.fill('#sampleInterval','2000')
    page.click('#readSegy')
    wait("D.name==='override.sgy'&&!D.preview")
    reject('override')
    assert len(downloads)==2 and not errors,errors
    browser.close()
    print('Paired NumPy exports passed ZIP, Python, browser and rejection checks.')
