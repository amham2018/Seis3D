"""Offline amplitude maps, gate cancellation and tile boundaries on a synthetic survey."""
import os
from pathlib import Path
import shutil
import sys
import threading

import numpy as np
from playwright.sync_api import sync_playwright
from benchmark_fold import rss


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev=page.evaluate
    page.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/').split('#')[0]+'#nordbank')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    page.click('#quickRms')
    for w,h,t in [(1440,900,0),(1200,760,8),(1440,900,8),(1200,760,0)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({t});gateLocate(126)')
        for metric in [0,1,2]:
            page.select_option('#gateAttribute',index=metric)
            assert ev('gateSurface()===gateCache.maps[$("gateAttribute").selectedIndex]')
            assert ev("['inspector','bench','dock'].every(id=>$(id).scrollWidth<=$(id).clientWidth+1)")
            assert ev("$('gateError').getBoundingClientRect().bottom<=innerHeight")
            if os.getenv('SEIS3D_LOG_DIR'):
                page.mouse.move(1,1)
                page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'gate-{w}-{t}-{metric}.png')
    # Extend the demo grid and trace length, then introduce a missing bin and a bad sample.
    ev("""() => {
      const n=1001,count=25200,headers=new Uint8Array(count*240),h=new DataView(headers.buffer)
      const values=new Float32Array(count*n)
      for(let j=0;j<count;j++){
       h.setInt32(j*240+188,1000+Math.floor(j/168))
       h.setInt32(j*240+192,2000+j%168)
       h.setUint16(j*240+114,n);h.setUint16(j*240+116,4000)
       for(let k=0;k<n;k++)values[j*n+k]=((j*73+k*19)%257-128)/128
      }
      values[2*n+500]=NaN
      loadData({name:'Synthetic',demo:true,n,count,headers,values,dt:4,fmt:5,text:'Synthetic'})
      G[1]=-1;gateLocate(500)
      $('gateRadius').value=500;$('gateRadius').dispatchEvent(new Event('change'))
    }""")
    # Cancel before the first callback and try to resume the obsolete job.
    assert ev("""() => {
      $('quickRms').click()
      const old=gateJob
      if(!old||$('gateProgress').hidden||gateCache)return false
      $('rmsSurfaceToggle').click()
      gateBatch(old)
      return !mapGate&&!gateCache&&!gateJob&&$('gateProgress').hidden
    }""")
    memory=[rss()]
    stop=threading.Event()

    def sample():
        while not stop.wait(.02):
            memory.append(rss())

    sampler=threading.Thread(target=sample)
    sampler.start()
    try:
        page.click('#quickRms')
        page.wait_for_function('gateCache?.b===1000')
    finally:
        stop.set()
        sampler.join()
    print('Process-tree RSS MiB before/peak',memory[0],max(memory))
    print(ev("""() => {
      const {tiles,compute,elapsed,maps}=gateCache
      const gl=document.createElement('canvas').getContext('webgl2')
      const info=gl?.getExtension('WEBGL_debug_renderer_info')
      return {tiles,compute,elapsed,bytes:maps.reduce((s,m)=>s+m.data.byteLength,0),
              renderer:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'unknown'}
    }"""))
    assert ev('gateCache.missing===1&&gateCache.incomplete===1&&gateCache.tiles>1')
    assert ev('gateCache.maps.every(m=>isNaN(m.data[1])&&isNaN(m.data[2]))')
    assert '1 missing, 1 incomplete' in page.inner_text('#gateError')
    # Inspect both sides of every interior tile seam plus the survey ends.
    stride=131072//1001
    ids=[0,3,25199]+[i+d for i in range(stride,25200,stride) for d in (-1,0)]
    values=((np.array(ids)[:,None]*73+np.arange(1001)*19)%257-128)/128
    ref=np.stack([np.sqrt((values**2).mean(1)),abs(values).max(1),abs(values).mean(1)])
    result=ev('ids=>gateCache.maps.map(m=>ids.map(i=>m.data[i]))',ids)
    np.testing.assert_allclose(result,ref,atol=1e-6,rtol=0)
    print('Checked',ref.size,'values, max absolute error',np.max(abs(result-ref)))
    assert ev("""() => {
      gateLocate(1)
      const old=gateJob
      gateLocate(1000)
      gateBatch(old)
      return old!==gateJob&&gateCache===null&&gateJob.a===500
    }""")
    page.wait_for_function('gateCache?.a===500&&gateCache.b===1000')
    edge=values[:,500:]
    np.testing.assert_allclose(ev('ids=>gateCache.maps.map(m=>ids.map(i=>m.data[i]))',ids),
                               [np.sqrt((edge**2).mean(1)),abs(edge).max(1),abs(edge).mean(1)],
                               atol=1e-6,rtol=0)
    assert ev('''() => {
      gateLocate(0)
      const old=gateJob
      gateTile(old)
      setSceneMode(0)
      gateBatch(old)
      return old.next>0&&!gateJob&&!gateCache&&!mapGate
    }''')
    assert not errors,errors
    browser.close()
