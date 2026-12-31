"""Compare NPY group-edge slopes with full-survey, independent Pearson correlations."""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright


def reference(cube,i,j,z,direction):
    left,center,right=cube[[i-direction,i,i+direction],j].astype(float)
    scores=[]
    for shift in range(-2,3):
        window=np.arange(z-4,z+5)
        corr=np.corrcoef([left[window-shift],center[window],right[window+shift]])
        scores.append(np.min(corr[1,[0,2]]))
    best=np.argmax(scores)
    if not np.isfinite(scores).all() or best in (0,4) or scores[best]<.65:
        return np.nan
    if any(abs(k-best)>1 and s>=scores[best]-.01 for k,s in enumerate(scores)):
        return np.nan
    a,b,c=scores[best-1:best+2]
    return best-2+.5*(c-a)/(2*b-a-c)


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    shape=(600,501,24)
    y,x,t=np.ogrid[:600,:501,:24]
    z=t-(y-300)*np.cos(x*.025)
    cube=(np.sin(.45*z)+.4*np.cos(.81*z)).astype('>f4')
    cube[300,20,12]=np.nan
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

    def shot(i):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.wait_for_timeout(250)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'slope418{i}.png')

    for sign in (-1,1):
        path=Path(folder)/('Depth.npy' if sign<0 else 'Time.npy')
        np.save(path,cube)
        side=path.with_suffix('.npy.json')
        vertical=[150,2.5,'m'] if sign<0 else [-8,2,'ms']
        side.write_text(json.dumps(dict(schema='seis3d.axes.v1',shape=shape,
            inline=[2000,sign*2],crossline=[2000,-3],vertical=vertical)))
        page.set_input_files('#file',[path,side])
        wait('name=>D.name===name&&!D.preview&&isWindow()',arg=path.name)
        page.click('#inlineWindow')
        wait('volume&&!D.preview&&D.offset===0')
        if sign>0:
            page.click('#status button:text("Next")')
            wait('volume&&!D.preview&&D.offset===150300')
        row=299 if sign<0 else 300
        ev('A=0;B=250;Z=12;switchTab(0)')
        ev('processPanel(true)')
        page.select_option('#attr','15')
        assert not page.is_visible('#useMargins')
        page.select_option('#attr','14')
        assert page.is_checked('#useMargins')
        page.fill('#slopeRadius','4')
        page.fill('#slopeLag','2')
        if sign<0:
            shot(0)
        ev('applyProcess()')
        wait('!processor',timeout=60000)
        assert ev("processed?.length===D.values.length&&pipeline.includes('adjacent IL')"),page.inner_text('#note')
        assert ev('[Y[A],X[B],sourceId(trace),verticalValue(Z)]')==[2000+2*sign*row,1250,row*501+251,vertical[0]+12*vertical[1]]
        assert 'Adjacent inline' in page.inner_text('#linkedReadout')
        if sign<0:
            ev('setTheme(8);paint()')
            shot(1)
        cols=[0,20,64,126,250,314,375,500]
        values=ev('cols=>cols.map(j=>Array.from(processed.slice((at(500-j,0))*24,(at(500-j,0)+1)*24)))',cols)
        result=np.array(values,dtype=float)
        expected=[[reference(cube,row,j,k,sign) for k in range(6,18)] for j in cols]
        np.testing.assert_allclose(result[:,6:18],expected,rtol=1e-5,atol=1e-6)
        assert abs(result[4,12]-sign)<.1 and np.isnan(result[1,12])
        assert np.isnan(result[:,:6]).all() and np.isnan(result[:,18:]).all()
        ev('A=Y.length-1;switchTab(0)')
        assert ev('Number.isNaN(amp(at(B,A),Z))')
        assert 'Survey edge' in page.inner_text('#linkedReadout')
        print(path.name,'boundary slope',result[4,12],flush=True)
    # Compare both margins of a two-row middle group to a single full-volume call.
    assert ev("""()=>{
      const n=48,width=3
      const values=Float32Array.from({length:4*width*n},(_,j)=>{
        const z=j%n-Math.floor(j/(width*n))
        return Math.sin(.45*z)+.4*Math.cos(.81*z)
      })
      const opt={width,attr:14,radius:4,lag:2}
      const full=slopeVolume(values,n,{...opt,grid:Int32Array.from({length:12},(_,j)=>j)})
      const middle=values.slice(width*n,3*width*n)
      const samples=new Float32Array(2*width*n)
      samples.set(values.subarray(0,width*n))
      samples.set(values.subarray(3*width*n),width*n)
      opt.grid=Int32Array.from({length:6},(_,j)=>j)
      const local=slopeVolume(middle,n,opt)
      const joined=slopeVolume(middle,n,{...opt,margin:{samples,low:6,high:9}})
      return local.every(Number.isNaN)&&joined.some(Number.isFinite)&&
        joined.every((v,i)=>Object.is(v,full[i+width*n]))
    }""")
    assert not errors,errors
    browser.close()
