"""Offline linked gate archive with independent NumPy and ZIP readers."""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
from zipfile import ZipFile

import numpy as np
from playwright.sync_api import sync_playwright


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    root=Path(folder)
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page()
    errors,downloads=[],[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('download',lambda d:downloads.append(d))
    page.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/').split('#')[0]+'#nordbank')
    page.set_default_timeout(12000)
    ev=page.evaluate
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    page.click('#quickRms')

    def save():
        with page.expect_download() as item:
            page.click('#saveGateMaps')
        path=item.value.path()
        with ZipFile(path) as archive:
            assert archive.testzip() is None and len(archive.namelist())==8
        with np.load(path,allow_pickle=False) as archive:
            data=dict(archive)
        meta=json.loads(data.pop('seis3d_gate_json').tobytes())
        assert meta['schema']=='seis3d.gate-maps.v1' and meta['order']==['inline','crossline']
        assert set(data)=={'inline','crossline','source_trace','status','rms','peak_abs','mean_abs'}
        assert data['status'].dtype=='uint8'
        return meta,data

    def shot(name):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.mouse.move(1,1)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

    for w,h,t in [(1440,900,0),(1200,760,8),(1440,900,8),(1200,760,0)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({t});gateLocate(126)')
        page.select_option('#gateAttribute',index=2)
        if w==1200 and t==8:
            shot('linked')
        page.click('#exportGateMaps')
        assert ev("document.querySelectorAll('#gatePreviews canvas').length===3")
        assert ev("Array.from(lab.querySelectorAll('.windowBody,#gatePreviews,.actions')).every(n=>n.scrollWidth<=n.clientWidth+1)")
        if w==1440 and t==0:
            meta,data=save()
            assert meta['vertical']==dict(unit='ms',origin=0,step=4,first=456,last=552)
            assert data['rms'].shape==(132,168)
        shot(f'export-{w}-{t}')
        page.keyboard.press('Escape')
    archive_path=root/'maps.npz'
    downloads[0].save_as(archive_path)
    page.set_input_files('#file',archive_path)
    page.wait_for_function('''$("note").textContent.includes("Open this NPZ in Python")''')
    assert ev('D.demo&&!lab.open')
    page.click('#exportGateMaps')
    ev('gateLocate(125)')
    page.click('#saveGateMaps')
    assert 'changed' in page.inner_text('#warning') and len(downloads)==1
    ev('closeLab()')

    cube=(np.arange(3*5*9,dtype='f4').reshape(3,5,9)-52)/8
    cube[0,0,1]=np.nan
    name='Private-test.npy'
    np.save(root/name,cube)
    axes=dict(schema='seis3d.axes.v1',shape=list(cube.shape),inline=[500,-2],
              crossline=[1000,-3],vertical=[20,2.5,'m'])
    sidecar=root/(name+'.json')
    sidecar.write_text(json.dumps(axes))

    def load(paths):
        page.set_input_files('#file',paths)
        page.wait_for_function("D.name==='Private-test.npy'&&!D.preview&&volume")
        ev("""() => {
            usePool([0,2])
            setSceneMode(0)
            G[1]=-1
            gateLocate(0)
            $('gateRadius').value=3
            $('gateRadius').dispatchEvent(new Event('change'))
        }""")
        page.click('#quickRms')
        page.click('#exportGateMaps')

    load([root/name,sidecar])
    shot('sparse')
    meta,data=save()
    assert meta['axes']=='NumPy sidecar'
    assert name not in str(meta) and meta['buffer']=='original' and meta['processing'] is None
    assert meta['counts']==dict(complete=13,missing=1,incomplete=1)
    assert meta['vertical']==dict(unit='m',origin=20,step=2.5,first=20,last=27.5)
    assert meta['gate']==dict(center=0,radius=3,first=0,last=3,indexBase=0,inclusive=True)
    np.testing.assert_array_equal(data['inline'],[496,498,500])
    np.testing.assert_array_equal(data['crossline'],[988,991,994,997,1000])
    expected_ids=np.arange(15,0,-1).reshape(3,5)
    expected_ids[0,1]=0
    np.testing.assert_array_equal(data['source_trace'],expected_ids)
    mask=np.zeros((3,5),dtype='u1')
    mask[0,1]=1
    mask[-1,-1]=2
    np.testing.assert_array_equal(data['status'],mask)
    gate=cube[::-1,::-1,:4].astype('f8')
    gate[0,1]=np.nan
    for key,ref in [('rms',np.sqrt(np.mean(gate**2,axis=2))),
                    ('peak_abs',abs(gate).max(axis=2)),('mean_abs',abs(gate).mean(axis=2))]:
        np.testing.assert_allclose(data[key],ref,rtol=1e-6,equal_nan=True)
    ev("closeLab();processed=D.values.map(v=>v*2);pipeline='Gain ×2';paint()")
    page.click('#exportGateMaps')
    meta,result=save()
    assert meta['buffer']=='processed' and meta['processing']['label']=='Gain ×2'
    np.testing.assert_array_equal(result['rms'],data['rms']*2)
    ev('closeLab();D.lengthConflicts=1')
    page.click('#exportGateMaps')
    assert not ev('lab.open') and len(downloads)==3
    ev("demo()")
    load([root/name])
    meta,data=save()
    assert meta['vertical']==dict(unit='sample',origin=0,step=1,first=0,last=3)
    assert meta['axes']=='indices'
    assert not errors,errors
    print('Offline NPZ maps, descending labels, masks, source IDs, native axes, buffer and stale-state checks passed.')
    browser.close()
