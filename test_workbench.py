"""Offline processing desk and independent NumPy amplitude/continuity checks."""
import io
import os
from pathlib import Path
import shutil
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


with sync_playwright() as p:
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
    for kind in (16,17,18):
        ev('setTheme('+('8' if kind==17 else '0')+')')
        page.click('#analysisLinks button:nth-child('+str(kind-15)+')')
        assert ev("num('attr')")==kind
        assert ev("methodList.scrollWidth<=methodList.clientWidth")
        if kind==16:
            page.fill('#gainLimit','0.5')
            page.click('button[onclick="applyProcess()"]')
            assert 'limit' in page.inner_text('#warning')
            page.fill('#gainLimit','12')
            page.click('button[data-method="7"]')
            page.click('button[data-method="16"]')
            assert ev("gainCaption.textContent.includes('Trace')")
        if kind==18:
            page.fill('#minBins','6')
        shot('desk'+str(kind))
        page.click('button[onclick="applyProcess()"]')
        page.wait_for_function("k=>processed && sampleQuantity()===attributeNames[k]",arg=kind)
        if kind!=16:
            assert ev("processed.every(x=>Number.isNaN(x)||x>=0&&x<=1)")
            assert (' / 3' if kind==17 else ' / 9') in page.inner_text('#linkedReadout')
        assert ev('processed.some(Number.isFinite)')
        if kind!=18:
            ev('switchTab(1)')
        page.wait_for_timeout(250)
        shot('result'+str(kind))
        page.click('#rawLayer')
        assert ev('!processed')
        page.click('#resultLayer')
        assert ev('!!processed')
        assert ev('layerInfo.textContent===pipeline')
        ev('clearProcess();switchTab(0)')

    def compute(a,options):
        n=a.shape[-1]
        out=ev("""([a,n,opt])=>{
          const v=Float32Array.from(a,x=>x===null?NaN:x)
          if(opt.width)opt.grid=Int32Array.from({length:v.length/n},(_,i)=>i)
          return Array.from(transform(v,n,1,opt))
        }""",[np.where(np.isfinite(a),a,None).ravel().tolist(),n,options])
        return np.array(out,float).reshape(a.shape)

    a=np.array([1e15,0,0,2,3,np.nan,0,0,0,-1,4])
    for limit in (0,12):
        floor=np.sqrt(np.nanmean(a*a))/limit if limit else 0
        ref=[]
        for k,v in enumerate(a):
            gate=a[max(k-1,0):k+2]
            div=max(floor,np.sqrt(np.nanmean(gate*gate)))
            ref.append(v/div if div else 0)
        np.testing.assert_allclose(compute(a,dict(attr=7,agcMode=True,radius=1,gainLimit=limit)),ref,rtol=1e-6)
        if not limit:
            np.testing.assert_allclose(compute(a,dict(attr=0,agc=1,timeGain=0)),ref,rtol=1e-6)

    cube=np.random.default_rng(413).normal(size=(3,5,9)).astype('f4').astype(float)
    cube[1,2,2]=np.nan
    cube[:,:,5:]=0
    for line in (True,False):
        ref=np.full_like(cube,np.nan)
        for y,x,k in np.ndindex(cube.shape):
            if not np.isfinite(cube[y,x,k]) or line and x in (0,4):
                continue
            rows=slice(y,y+1) if line else slice(max(0,y-1),y+2)
            w=cube[rows,max(0,x-1):x+2,max(0,k-1):k+2]
            w=w[...,np.isfinite(w).all(axis=(0,1))]
            energy=(w*w).sum()*w.shape[0]*w.shape[1]
            if energy:
                s=(w.sum(axis=(0,1))**2).sum()/energy
                ref[y,x,k]=s if line else 1-s
        actual=compute(cube,dict(attr=11,width=5,minBins=3,line=line,discontinuity=not line,radius=1))
        np.testing.assert_allclose(actual,ref,atol=1e-6)
    buf=io.BytesIO()
    np.save(buf,np.ones((5,32),dtype='f4'))
    page.set_input_files('#file',dict(name='Line.npy',mimeType='application/octet-stream',buffer=buf.getvalue()))
    page.wait_for_function("D.name==='Line.npy'&&!D.preview")
    assert ev('!volume')
    ev('processPanel(true,17)')
    page.click('button[onclick="applyProcess()"]')
    assert 'ordered' in page.inner_text('#warning')
    page.check('#lineOrdered')
    page.click('button[onclick="applyProcess()"]')
    page.wait_for_function('!!processed')
    assert ev('processed.every((v,i)=>i<32||i>=128?Number.isNaN(v):v===1)')
    assert not errors,errors
    browser.close()
    print('Offline processing, AGC and 2D/3D NumPy checks passed.')
