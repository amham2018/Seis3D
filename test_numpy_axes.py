"""Validate NPY axis metadata, source identity and SEG-Y bytes in Chromium."""
import json
from pathlib import Path
import shutil
import struct
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    root = Path(folder)
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait, ev = page.wait_for_function, page.evaluate
    wait('D.demo')

    def load(name, axes, invalid=False, suffix='.json'):
        path = root/name
        sidecar = root/(name+suffix)
        sidecar.write_text(json.dumps(axes).replace('Infinity','1e999'))
        page.set_input_files('#file', [sidecar, path])
        if invalid:
            wait("$('note').textContent.startsWith('Import stopped')")
            assert ev("D.name==='line.npy' && D.dt===2")
        else:
            wait('name=>D.name===name&&!D.preview', arg=name)

    def snapshot():
        page.click('#surveyInfo')
        with page.expect_download() as dl:
            page.click('#saveFacts')
        facts = json.loads(dl.value.path().read_text())
        assert facts['geometry']['basis']==facts['vertical']['basis']=='NumPy sidecar'
        ev('closeLab()')
        return facts

    line = np.arange(48,dtype='>f4').reshape(6,8)
    np.save(root/'line.npy',line)
    axes = dict(schema='seis3d.axes.v1',shape=line.shape,inline=[42,1],
                crossline=[200,-3],vertical=[-4,2,'ms'])
    load('line.npy',axes)
    assert ev('[val(5,20),val(5,21),verticalValue(7)]')==[42,185,10]
    assert snapshot()['arrayAxes']['file']=='line.npy.json'
    ev('exportPanel()')
    with page.expect_download() as dl:
        page.click('button[onclick="exportData(\'sgy\')"]')
    data = dl.value.path().read_bytes()
    for i,row in enumerate(line):
        pos = 3600+272*i
        assert struct.unpack_from('>ii',data,pos+188)==(42,200-i*3)
        assert struct.unpack_from('>h4xHH',data,pos+108)==(-4,8,2000)
        np.testing.assert_array_equal(np.frombuffer(data,'>f4',8,pos+240),row)
    ev('closeLab()')

    shape = (600,501,8)
    cube = np.arange(np.prod(shape),dtype=np.int32).reshape(shape)
    np.save(root/'cube.npy',cube)
    axes.update(shape=shape,inline=[2000,-2],crossline=[100,3],vertical=[150,2.5,'m'])
    for change in [dict(shape=[600,500,8]),dict(inline=[1,0]),dict(vertical=[0,1,'ft']),
                   dict(vertical=[0,float('inf'),'m']),dict(vertical=[0,-1,'m'])]:
        load('cube.npy',{**axes,**change},True)
    load('cube.npy',axes,True,'.other.json')
    load('cube.npy',axes)
    assert ev('isWindow() && D.count===300000 && verticalValue(7)===167.5')
    ev('qc();reviewGate()')
    page.fill('#planY','802,2000,2')
    page.fill('#planX','100,1600,3')
    page.click('#scanPlan')
    page.wait_for_selector('#gridCsv',timeout=90000)
    report = page.inner_text('#lab')
    assert '0 missing' in report and '0 off-grid' in report and '300600 / 300600' in report,report[:900]
    ev('closeLab();surveyPanel();indexSource()')
    for field,value in zip(['iy0','iy1','ix0','ix1'],[900,894,1330,1360]):
        page.fill('#'+field,str(value))
    page.click('#loadRegion')
    wait('D.region&&volume')
    np.testing.assert_array_equal(ev('Array.from(D.values)'),cube[550:554,410:421].ravel())
    assert ev('[Y[0],X[0],sourceId(at(0,0)),amp(at(0,0),2)]')==[894,1330,553*501+411,cube[553,410,2]]
    ev("$('mode').selectedIndex=2;switchTab(0);probe(37,L/2+41,true);probe(W-25,L/2+50,true)")
    readout = page.inner_text('#linkedReadout')
    assert f'Source trace {553*501+411}' in readout and 'Depth (m) 167.5' in readout, readout
    assert f'Raw amplitude {cube[553,410,7]}' in readout
    ev("$('mode').selectedIndex=0;switchTab(0)")
    facts = snapshot()
    assert facts['arrayAxes']['shape']==list(shape)
    assert facts['counts']==dict(source=300600,loaded=44,selected=44)
    assert facts['vertical']['end']==167.5
    with page.expect_download() as cache:
        ev('portable()')
    cache.value.save_as(root/'region.s3dc')
    ev('surveyPanel();returnSource()')
    wait('!D.region&&!D.preview&&isWindow()')
    assert ev('val(501,20)===1998 && D.depthStep===2.5')
    page.set_input_files('#file',root/'line.npy')
    wait("D.name==='line.npy'")
    assert ev('!D.dt && !D.depthStep && val(5,21)===5')
    page.set_input_files('#file',root/'region.s3dc')
    wait('D.region&&volume')
    assert snapshot()['arrayAxes']==facts['arrayAxes']
    assert ev('val(0,20)===900 && verticalValue(7)===167.5')
    assert not errors,errors
    browser.close()
    print('NumPy sidecar validation, SEG-Y export, regional reads and fallback passed.')
