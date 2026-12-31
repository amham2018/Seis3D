"""Offline NumPy Fortran order, cross-batch sample placement and sidecar round trip."""
import io
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
from zipfile import ZipFile

import numpy as np
from playwright.sync_api import sync_playwright


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=880))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    page.wait_for_function('D.demo')
    ev=page.evaluate
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    page.set_default_timeout(10000)
    root=Path(folder)
    def load(path,axes=None):
        paths=[path]
        if axes:
            sidecar=root/(path.name+'.json')
            sidecar.write_text(json.dumps(axes))
            paths.append(sidecar)
        page.set_input_files('#file',paths)
        name=path.name
        if path.suffix=='.npz':
            page.click('button[onclick="unpack()"]')
            name='section.npy'
        page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
        assert ev("D.arrayOrder==='Fortran' && info.textContent.includes('Fortran order')")

    for dtype in ['>i2','<u2','>u4','<i4','i1','u1','<f4','>f8']:
        a=np.asfortranarray(np.arange(4*23).reshape(4,23).astype(dtype))
        path=root/('line'+dtype.replace('>','be').replace('<','le')+'.npy')
        np.save(path,a)
        load(path)
        np.testing.assert_array_equal(ev('Array.from(D.values)'),a.ravel())
    a=np.asfortranarray(np.arange(180,dtype='f4').reshape(6,30))
    a[1,15]=np.nan
    a[4,22]=np.inf
    np.savez_compressed(root/'lines.npz',section=a)
    load(root/'lines.npz')
    a[4,22]=np.nan
    np.testing.assert_array_equal(np.array(ev('Array.from(D.values)'),float),a.ravel())

    # Several 8 MiB input batches, asymmetric dimensions and signed survey steps.
    y,x,z=np.ogrid[:84,:92,:300]
    t=z-9*np.sin(x/15)-6*np.cos(y/11)-14*(x>40+y//7)
    cube=np.asfortranarray((np.sin(.42*t)+.56*np.sin(.23*t+.04*y)+.4*np.cos(.67*t+.1*x)).astype('>f8'))
    path=root/'Shelf.npy'
    np.save(path,cube)
    axes=dict(schema='seis3d.axes.v1',shape=cube.shape,inline=[1200,-2],crossline=[500,3],vertical=[100,2,'ms'])
    load(path,axes)
    assert ev('volume && D.dt===2 && !D.little')
    assert ev('[val(0,20),val(0,21),val(92,20),val(91,21),verticalValue(299)]')==[1200,500,1198,773,698]
    for width,height,theme in [(1440,880,0),(1200,760,8),(1440,880,8),(1200,760,0)]:
        page.set_viewport_size(dict(width=width,height=height))
        ev(f'setTheme({theme});switchTab(0)')
        page.wait_for_timeout(200)
        shot(f'cube426-{width}-{theme}')
        ev('surveyPanel(true)')
        assert 'Fortran' in page.inner_text('#lab')
        shot(f'info426-{width}-{theme}')
        ev('closeLab()')
    ev('surveyPanel(true)')
    with page.expect_download() as dl:
        page.click('#saveFacts')
    facts=json.loads(dl.value.path().read_text())
    assert facts['encoding']['arrayOrder']=='Fortran'
    ev('closeLab();exportPanel()')
    with page.expect_download() as dl:
        page.click('#savePair')
    with ZipFile(dl.value.path()) as archive:
        out=np.load(io.BytesIO(archive.read('survey.npy')),allow_pickle=False)
        meta=json.loads(archive.read('survey.npy.json'))
    assert out.flags.c_contiguous
    np.testing.assert_array_equal(out,cube.astype('f4'))
    assert meta['inline']==axes['inline'] and meta['crossline']==axes['crossline']
    ev('closeLab()')
    np.save(root/'oversize.npy',np.zeros((300001,2),dtype='u1',order='F'))
    page.set_input_files('#file',root/'oversize.npy')
    page.wait_for_function("note.textContent.includes('Fortran-order array exceeds')")
    assert ev("D.name==='Shelf.npy'")
    assert not errors,errors
    print('Fortran NPY matrix, compressed NPZ, missing samples, signed axes and full export passed.')
    browser.close()
