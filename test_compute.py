"""Offline WebGPU RMS, explicit software test, cancellation and CPU fallback."""
import os
from pathlib import Path
import shutil
import sys
import time

import numpy as np
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    args=['--enable-unsafe-webgpu','--use-angle=swiftshader','--enable-features=Vulkan']
    browser=p.chromium.launch(executable_path=shutil.which('chromium'),args=args)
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
    def shot(name):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'480.png'))
    def start(mode=1,r=8):
        ev('processPanel(true)')
        page.select_option('#computeMode',str(mode))
        page.fill('#windowRadius',str(r))
    def apply():
        t=time.perf_counter()
        ev('applyProcess()')
        page.wait_for_function('!processor',timeout=60000)
        print(page.inner_text('#note'),round(time.perf_counter()-t,3),'seconds',flush=True)
        assert ev('!!processed') and 'complete' in page.inner_text('#note')
    start(0)
    apply()
    ev('window.rmsBaseline=processed;true')
    start()
    if os.getenv('SEIS3D_LOG_DIR'):
        ev('applyProcess()')
        shot('running')
        page.click('#cancelProcessing',timeout=3000)
        shot('canceled')
    else:
        ev("applyProcess();$('cancelProcessing').click()")
    assert ev("!processor&&processed===window.rmsBaseline&&$('cancelProcessing').hidden")
    ev("say('CPU reference retained')")
    start()
    shot('setup')
    apply()
    assert ev("pipeline.includes('WebGPU software')"),ev('pipeline')
    ev('setTheme(8);switchTab(1)')
    page.wait_for_timeout(250)
    shot('volume')
    assert ev('processed.every((v,i)=>Math.abs(v-window.rmsBaseline[i])<=1e-6+1e-5*Math.abs(window.rmsBaseline[i]))')
    start()
    apply()
    assert ev("pipeline.includes('WebGPU software')")
    # Non-workgroup-aligned traces, a short final tile and nonfinite samples.
    result=ev("""async()=>{
      const n=257,v=Float32Array.from({length:1023*n},(_,i)=>i%17-8)
      v[1019*n-1]=NaN;v[1019*n]=Infinity;v[1020*n+7]=-Infinity
      const ticks=[],a=await computeRMS(v,n,64,p=>ticks.push(p),100)
      const cpu=windowAttribute(v,n,{attr:7,radius:64,minValid:100})
      if(ticks.length!==2||ticks.at(-1)!==100)throw Error('Missing tile')
      if(!a.result.every((x,i)=>Number.isNaN(cpu[i])?Number.isNaN(x):Math.abs(x-cpu[i])<=1e-6+1e-5*cpu[i]))throw Error('CPU mismatch')
      return Array.from(a.result.slice(1018*n))
    }""")
    x=(np.arange(1018*257,1023*257)%17-8).astype(float).reshape(-1,257)
    x[0,-1]=x[1,0]=x[2,7]=np.nan
    frames=np.lib.stride_tricks.sliding_window_view(np.pad(x,((0,0),(64,64)),constant_values=np.nan),129,axis=1)
    expected=np.sqrt(np.nanmean(frames**2,axis=-1))
    # Edge padding is outside the trace and does not count against coverage.
    gaps=np.lib.stride_tricks.sliding_window_view(np.pad(np.isnan(x),((0,0),(64,64))),129,axis=1)
    expected[gaps.any(axis=-1)]=np.nan
    np.testing.assert_allclose(np.array(result,dtype=float).reshape(x.shape),expected,rtol=1e-5,atol=1e-6)
    ev('D.values[0]=1e25')
    start()
    apply()
    assert ev("pipeline.includes('CPU fallback')&&processed[0]>1e24")
    shot('fallback')
    assert not errors,errors
    print('Software WebGPU, CPU parity, NumPy, cancellation and fallback passed.')
    browser.close()
