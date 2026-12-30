"""Offline worker and analytic plane tests for local structural slope."""
import os
from pathlib import Path
import shutil
import sys
import time

import numpy as np
from playwright.sync_api import sync_playwright


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'460.png'))


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1500,height=900))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    page.wait_for_function('D.demo')
    ev=page.evaluate
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    for kind in (14,15):
        ev('processPanel(true)')
        page.select_option('#attr',str(kind))
        if kind==14:
            page.fill('#slopeLag','1')
            page.click('button[onclick="applyProcess()"]')
            assert '2–12' in page.inner_text('#warning')
            page.fill('#slopeLag','4')
            ev("warn('')")
        shot('setup'+str(kind))
        start=time.perf_counter()
        page.click('button[onclick="applyProcess()"]')
        page.wait_for_function("processed && pipeline.includes('samples/bin')",timeout=60000)
        print('Demo wall seconds',kind,round(time.perf_counter()-start,2),flush=True)
        assert ev("processed.some(Number.isFinite)&&sampleQuantity().includes('samples/bin')")
        ev('switchTab(1)')
        page.wait_for_timeout(300)
        shot('output'+str(kind))
        ev('toggleProcess()')
        assert ev('!processed')
        ev('clearProcess();setTheme(8)')

    def run(data,attr,hole=-1):
        y,x,n=data.shape
        result=ev("""([arr,attr,hole,width,n])=>{
          const grid=Int32Array.from({length:arr.length/n},(_,k)=>k===hole?-1:k)
          const values=Float32Array.from(arr,v=>v===null?NaN:v)
          return Array.from(slopeVolume(values,n,{grid,width,attr,radius:8,lag:4}))
        }""",[np.where(np.isfinite(data),data,None).ravel().tolist(),attr,hole,x,n])
        return np.array(result,dtype=float).reshape(data.shape)

    y,x,t=np.indices((5,5,310))
    for il,xl in [(1.25,-.75),(-1.5,1.5),(0,0)]:
        z=t-il*(y-2)-xl*(x-2)
        plane=np.sin(.35*z)+.4*np.cos(.61*z)
        for kind,expected in [(14,il),(15,xl)]:
            slopes=run(plane,kind)
            core=slopes[1:-1,1:-1,12:-12]
            assert np.isfinite(core).all()
            error=np.median(np.abs(core-expected))
            print('Direction, true slope, median absolute error',kind,expected,round(error,5))
            assert error<.1 and np.max(np.abs(core[:,:,255:257]-expected))<.1
            assert np.isnan(slopes[:,:,:12]).all() and np.isnan(slopes[:,:,-12:]).all()
            assert np.isnan(slopes[[0,-1]] if kind==14 else slopes[:,[0,-1]]).all()
    assert np.isnan(run(np.ones_like(t),14)).all()
    assert np.isnan(run(t%2,15)).all()
    assert np.isnan(run(plane,15,12)[2,1:4]).all()
    plane[1,2,268]=np.nan
    g=run(plane,14)[2,2]
    assert np.isnan(g[256:281]).all() and np.isfinite(g[[255,281]]).all()
    assert not errors,errors
    browser.close()
    print('Analytic slopes, ambiguity, edges, gaps and tile checks passed.')
