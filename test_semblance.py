"""Offline 3D semblance on a reverse-ordered, sparse SEG-Y survey."""
import os
from pathlib import Path
import shutil
import struct
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright


def reference(cube, coords, minimum):
    result=np.full((len(coords),cube.shape[-1]),np.nan)
    for j,(y,x) in enumerate(coords):
        block=cube[max(0,y-1):y+2,max(0,x-1):x+2].reshape(-1,cube.shape[-1])
        # The fixture has one absent bin and no entirely missing records.
        block=block[~np.isnan(block).all(axis=1)].astype(float)
        if len(block)<minimum:
            continue
        complete=np.isfinite(block).all(axis=0)
        numerator=np.where(complete,block.sum(axis=0)**2,0)
        denominator=np.where(complete,len(block)*(block**2).sum(axis=0),0)
        power=np.convolve(denominator,np.ones(5),'same')
        np.divide(np.convolve(numerator,np.ones(5),'same'),power,out=result[j],
                  where=(power>0)&np.isfinite(cube[y,x]))
    return result


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    y,x,z=np.ogrid[:21,:25,:96]
    cube=(np.sin(z*.33+y*.035+x*.02+1.4*(x>12))+.4*np.cos(z*.6+x*.15)).astype('f4')
    cube[:5,:5]=1
    cube[2,2]=-1
    cube[10,10]=np.nan
    cube[10,12,45:48]=np.nan
    cube[14:17,14:17]=0
    coords=[(i,k) for i in reversed(range(21)) for k in reversed(range(25)) if (i,k)!=(10,10)]
    path=Path(folder)/'Shelf.sgy'
    data=bytearray(b'C01 SYNTHETIC'.ljust(3200)+bytes(400))
    for pos,v in [(3216,2000),(3220,96),(3224,5),(3228,4),(3500,256),(3502,1)]:
        struct.pack_into('>H',data,pos,v)
    for i,k in coords:
        header=bytearray(240)
        struct.pack_into('>HH',header,114,96,2000)
        struct.pack_into('>ii',header,188,100+i,200+k)
        data.extend(header+cube[i,k].astype('>f4').tobytes())
    path.write_bytes(data)
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=880))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev,wait=page.evaluate,page.wait_for_function
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo')
    page.set_input_files('#file',path)
    page.click('#readSegy')
    wait("D.name==='Shelf.sgy'&&!D.preview&&volume")

    def capture(index):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.wait_for_timeout(250)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'sem415{index}.png')

    for minimum in (2,8,9):
        ev('processPanel(true)')
        page.select_option('#attr','11')
        page.fill('#windowRadius','2')
        if minimum==2:
            assert page.input_value('#minBins')=='2'
        if minimum==8:
            page.fill('#minBins','10')
            ev('applyProcess()')
            assert '2 to 9' in page.inner_text('#warning')
        page.fill('#minBins',str(minimum))
        assert not page.inner_text('#warning')
        if minimum==9:
            capture(0)
        page.click('button[onclick="applyProcess()"]')
        wait("m=>!!processed&&!processor&&pipeline.includes('≥'+m+' bins')",arg=minimum)
        actual=np.array(ev('Array.from(processed)'),dtype=float).reshape(-1,96)
        np.testing.assert_allclose(actual,reference(cube,coords,minimum),rtol=1e-6,atol=1e-7)
        assert np.isclose(actual[coords.index((2,2)),0],49/81)
        assert np.isnan(actual[coords.index((15,15)),0])
        ev('A=10;B=11;Z=46;switchTab(0)')
        text=page.inner_text('#linkedReadout')
        assert '8 / 9' in text and '3D semblance' in text,text
        assert ('Below minimum' in text)==(minimum==9)
    ev('setTheme(8);paint()')
    capture(1)
    ev('A=0;B=0;paint()')
    assert '4 / 9' in page.inner_text('#linkedReadout')
    ev('toggleProcess()')
    assert 'Loaded bins' not in page.inner_text('#linkedReadout')
    ev('toggleProcess();A=10;B=10;paint()')
    assert 'Missing bin' in page.inner_text('#linkedReadout')
    assert not errors,errors
    print('Sparse 3D semblance, polarity, energy, gaps, thresholds and cursor passed.')
    browser.close()
