"""Offline NPZ comparison against an independent NumPy perturbation and invalid references."""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    root=Path(folder)
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=900))
    page.set_default_timeout(12000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev=page.evaluate
    page.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/').split('#')[0]+'#nordbank')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    ev('gateLocate(126)')
    page.click('#quickRms')
    page.click('#exportGateMaps')
    with page.expect_download() as item:
        page.click('#saveGateMaps')
    original=root/'original.npz'
    item.value.save_as(original)
    page.keyboard.press('Escape')
    with np.load(original,allow_pickle=False) as data:
        active=dict(data)
    ref={k:v.copy() for k,v in active.items()}
    meta=json.loads(ref['seis3d_gate_json'].tobytes())
    ny,nx=meta['shape']
    y,x=np.mgrid[0:ny,0:nx]
    factor=1+.35*np.exp(-((y-35)**2+(x-65)**2)/400)-.24*np.exp(-((y-75)**2+(x-123)**2)/550)
    ref['status'][0,0:2]=[1,2]
    ref['source_trace'][0,0]=0
    meta['counts']=dict(complete=ny*nx-2,missing=1,incomplete=1)
    keys=['rms','peak_abs','mean_abs']
    for k in keys:
        ref[k]*=factor
        ref[k][0,:2]=np.nan

    def encode(value):
        return np.frombuffer(json.dumps(value,sort_keys=True).encode(),dtype='u1')

    ref['seis3d_gate_json']=encode(meta)
    source=root/'reference.npz'
    np.savez(source,**ref)

    def choose(path):
        page.set_input_files('#gateFile',path)
        page.wait_for_function("!$('gateResults').hidden||!$('gateCheck').textContent.startsWith('Checking')")
        return page.inner_text('#gateCheck')

    def shot(name):
        assert ev("Array.from(lab.querySelectorAll('.windowBody,.gateStats')).every(n=>n.scrollWidth<=n.clientWidth+1)")
        assert ev("$('visitGate').getBoundingClientRect().bottom<=innerHeight")
        if os.getenv('SEIS3D_LOG_DIR'):
            page.mouse.move(1,1)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

    page.click('#compareGateBtn')
    result=choose(original)
    assert '0 status differences' in result,result
    assert page.is_disabled('#gateLargest') and page.is_disabled('#gateGap')
    result=choose(source)
    assert '2 status differences' in result,result
    for j,status in enumerate(['missing','incomplete']):
        page.click('#gateGap')
        assert f'XL {2000+j}' in page.inner_text('#gatePoint')
        assert 'Reference '+status in page.inner_text('#gatePairStatus')
        assert page.inner_text('#gateVal2')=='—'
        shot('gap-'+status)
    rows=page.locator('#gateDifferences tr')
    for i,k in enumerate(keys):
        delta=active[k].astype(float)-ref[k]
        a,b=np.unravel_index(np.nanargmax(abs(delta)),delta.shape)
        cells=rows.nth(i).locator('td').all_text_contents()
        np.testing.assert_allclose(list(map(float,cells[1:4])),
             [np.nanmean(delta),np.sqrt(np.nanmean(delta**2)),np.nanmax(abs(delta))],rtol=5e-5)
        assert cells[4]==f'{1000+a} / {2000+b}'
        rows.nth(i).locator('button').click()
        page.click('#gateLargest')
        np.testing.assert_allclose(float(page.inner_text('#gateVal2')),delta[a,b],rtol=5e-5)
        if i==0:
            page.locator('.gatePlot canvas').first.press('ArrowRight')
            assert f'XL {2001+b}' in page.inner_text('#gatePoint')
            page.click('#gateLargest')
            shot('compare-dark')
        if i==2:
            page.set_viewport_size(dict(width=1200,height=760))
            ev('setTheme(8)')
            shot('compare-light')
    page.click('#visitGate')
    assert ev("[A,B,$('gateAttribute').selectedIndex,mapGate]")==[int(a),int(b),2,True]
    page.click('#compareGateBtn')
    for width,height,theme in [(1200,760,0),(1440,900,8)]:
        page.set_viewport_size(dict(width=width,height=height))
        ev(f'setTheme({theme})')
        assert 'paired bins' in choose(source)
        shot('compare-'+str(width))
    bad=root/'invalid.npz'

    def reject(msg,**parts):
        np.savez(bad,**{**ref,**parts})
        note=choose(bad)
        assert msg in note and page.is_hidden('#gateResults') and page.is_disabled('#visitGate'),note

    reject('inline differs',inline=ref['inline']+1)
    reject('crossline differs',crossline=ref['crossline'][::-1].copy())
    reject('shape',peak_abs=ref['peak_abs'][:-1])
    reject('disagrees',status=active['status'],source_trace=active['source_trace'])
    reject('vertical',seis3d_gate_json=encode({**meta,'vertical':{**meta['vertical'],'origin':1}}))
    reject('gate',seis3d_gate_json=encode({**meta,'gate':{**meta['gate'],'radius':10}}))
    reject('processing',seis3d_gate_json=encode({**meta,'processing':{'label':'changed'}}))
    empty=np.full((ny,nx),np.nan,dtype='f4')
    reject('No complete bins',**{k:empty for k in keys},source_trace=active['source_trace'],
           status=np.full((ny,nx),2,dtype='u1'),
           seis3d_gate_json=encode({**meta,'counts':dict(complete=0,missing=0,incomplete=ny*nx)}))
    damaged=bytearray(original.read_bytes())
    damaged[212]^=1
    bad.write_bytes(damaged)
    assert 'Checksum' in choose(bad)
    assert 'paired bins' in choose(original)
    ev('gateLocate(127)')
    page.click('#visitGate')
    assert page.is_hidden('#gateResults') and 'changed' in page.inner_text('#gateCheck')
    assert not errors,errors
    print('Gate comparison passed offline, including all metrics, alignment, masks, navigation, CRC and stale state.')
    browser.close()
