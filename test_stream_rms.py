"""Offline RMS export across the 300,000 trace limit with a local writable stream."""
from pathlib import Path
import json
import os
import shutil
import sys
import tempfile
import numpy as np
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    x=np.arange(300600*12,dtype='i4').reshape(-1,12)%23-11
    x=x.astype('>f4')
    x[[255,256,8447,8448,299999,300000,-1],5]=np.nan
    x[[255,8448,300000],6]=np.nan
    x[[256,8447,299999],0]=np.finfo(np.float32).max
    x[8449]=1e-30
    x[300001]=np.inf
    x[0,1]=500
    path=Path(tmp)/'synthetic.npy'
    np.save(path,x.reshape(600,501,12))
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1500,height=900))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev=page.evaluate
    def shot(label):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(label+'490.png'))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    page.wait_for_function('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    page.set_input_files('#file',path)
    page.wait_for_function("D.name==='synthetic.npy'&&!D.preview&&isWindow()")
    # Replace the native chooser only. Use a real browser-private file for writes.
    ev("""async()=>{
      const root=await navigator.storage.getDirectory()
      window.target=await root.getFileHandle('synthetic-rms.npy',{create:true})
      window.showSaveFilePicker=async()=>target
      window.sizes=[]
      const write=FileSystemWritableFileStream.prototype.write
      FileSystemWritableFileStream.prototype.write=function(chunk){
        sizes.push(chunk.byteLength)
        return write.call(this,chunk)
      }
      usePool([2,0],'test filter');processPanel(true)
    }""")
    before=ev('[D.offset,pool.map(sourceId),A,B,Z]')
    page.fill('#windowRadius','2')
    page.fill('#rmsCoverage','80.5')
    page.click('#rmsFile')
    assert 'whole percentage' in page.inner_text('#warning')
    page.fill('#rmsCoverage','80')
    assert '4 of 5' in page.inner_text('#coverageNote')
    assert not page.inner_text('#warning')
    shot('coverage')
    ev('applyProcess()')
    page.wait_for_function('!processor')
    assert ev("pipeline.includes('80% valid')")
    with page.expect_download() as dl:
        ev("download(new Blob([processed]),'interactive.bin')")
    interactive=np.fromfile(dl.value.path(),dtype='<f4').reshape(-1,12)
    assert interactive.shape==(300000,12)
    ev("processPanel(true)")
    page.fill('#windowRadius','2')
    page.fill('#rmsCoverage','80')
    page.click('#rmsFile')
    page.fill('#rmsFirst','9')
    page.fill('#rmsLast','2')
    assert page.is_disabled('#rmsWrite')
    page.fill('#rmsFirst','2')
    page.fill('#rmsLast','9')
    shot('setup')
    ev("""async()=>{
      const b=$('rmsProgress')
      const obs=new MutationObserver(()=>{
        if(b.value>=256){obs.disconnect();$('rmsCancel').click()}
      })
      obs.observe(b,{attributes:true})
      await $('rmsWrite').onclick()
    }""")
    assert 'canceled' in page.inner_text('#rmsStatus'),page.inner_text('#rmsStatus')
    assert ev('target.getFile().then(f=>f.size)')==0
    ev('setTheme(8);sizes.length=0')
    page.click('#rmsWrite')
    page.wait_for_function("!$('rmsWrite').disabled")
    print(page.inner_text('#rmsStatus'),flush=True)
    assert page.is_visible('#rmsMeta')
    shot('complete')
    assert ev('[D.offset,pool.map(sourceId),A,B,Z]')==before
    sizes=ev('sizes')
    assert len(sizes)>35 and max(sizes)<=8192*8*4
    with page.expect_download() as dl:
        page.click('#rmsMeta')
    info=json.loads(dl.value.path().read_text())
    assert info['minValidPercent']==80
    assert [info[k] for k in ['firstSourceTrace','radius','firstSample','lastSample','shape']]==[1,2,2,9,[300600,8]]
    page.click('#rmsWrite')
    page.wait_for_function("!$('rmsWrite').disabled")
    assert 'unchanged' in page.inner_text('#rmsStatus')
    with page.expect_download() as dl:
        ev("target.getFile().then(f=>download(f,'result.npy'))")
    y=np.load(dl.value.path())
    assert y.shape==(300600,8)
    np.testing.assert_array_equal(y[:300000],interactive[:,2:10])
    assert np.isfinite(interactive[256,0]) and interactive[8449,0]>0
    assert np.isnan(interactive[255,4]) and np.isfinite(interactive[256,4])
    for start in range(0,len(x),5000):
        block=x[start:start+5000].astype(float)
        frames=np.lib.stride_tricks.sliding_window_view(block,5,axis=1)
        count=np.isfinite(frames).sum(-1)
        expected=np.sqrt(np.where(np.isfinite(frames),frames**2,0).sum(-1)/np.maximum(count,1))
        expected[(count<4)|~np.isfinite(block[:,2:10])]=np.nan
        np.testing.assert_allclose(y[start:start+len(block)],expected,rtol=1e-5,atol=0)
    # Confirm the stream path decodes fixed SEG-Y and SU, including the last trace.
    out=ev("""async()=>{
      async function read(su,conflict){
        const total=259,n=5,start=su?0:3600,stride=260
        const raw=new ArrayBuffer(start+stride*total),d=new DataView(raw)
        if(!su){
          d.setUint16(3216,2000);d.setUint16(3220,n);d.setUint16(3224,5)
          d.setUint16(3500,256);d.setUint16(3502,1)
        }
        for(let j=0;j<total;j++){
          const pos=start+stride*j
          d.setUint16(pos+114,conflict===true&&j===258?4:n,su)
          d.setUint16(pos+116,2000,su)
          d.setInt32(pos+188,100+Math.floor(j/7)*2,su)
          d.setInt32(pos+192,500-j%7*3+(conflict==='gap'&&j===258?1:0),su)
          d.setInt16(pos+108,conflict==='time'&&j===256?1:-8,su)
          if(!su)d.setInt16(pos+214,-2)
          if(conflict==='offset'&&j===258)d.setInt32(pos+36,100,su)
          for(let k=0;k<n;k++)d.setFloat32(pos+240+k*4,j+k,su)
        }
        const job=decodeJob(),rows=[]
        try{
          return await new Promise((resolve,reject)=>{
            job.onerror=e=>reject(Error(e.message))
            job.onmessage=({data:m})=>{
              if(m.error)return resolve(m.error)
              if(m.finished)return resolve([rows,rmsOutputAxes(m.grid,1,3)])
              if(m.rmsBlock){rows.push(...m.rmsBlock);job.postMessage('next')}
            }
            job.postMessage({f:new File([raw],su?'synthetic.su':'synthetic.sgy'),options:{little:su},
              stream:{a:0,b:n-1,n,start,total,stride,radius:1,mapping:[189,193]}})
          })
        }finally{job.terminate()}
      }
      return [await read(false,false),await read(true,false),await read(false,true),
              await read(false,'gap'),await read(true,'time'),await read(false,'offset')]
    }""")
    a=np.arange(259)[:,None]+np.arange(5)
    ref=np.stack([np.sqrt(np.mean(a[:,max(0,i-1):i+2]**2,axis=1)) for i in range(5)],axis=1)
    for (block,grid),origin in zip(out[:2],[-2,-6]):
        assert grid['shape']==[37,7,3] and grid['vertical']==[origin,2,'ms']
        assert grid['inline']==[100,2] and grid['crossline']==[500,-3]
        np.testing.assert_allclose(block,ref.ravel(),rtol=1e-5,atol=1e-6)
    assert 'length conflict' in out[2]
    assert 'Irregular grid' in out[3] and 'timing' in out[4] and 'offset' in out[5]
    ev('closeLab();window.showSaveFilePicker=undefined;processPanel(true)')
    page.fill('#windowRadius','0')
    page.click('#rmsFile')
    page.fill('#rmsLast','0')
    with page.expect_download() as dl:
        page.click('#rmsWrite')
    np.testing.assert_array_equal(np.load(dl.value.path())[:,0],np.where(np.isfinite(x[:,0]),abs(x[:,0]),np.nan))
    print('SEG-Y, SU, header conflict and browser download fallback passed.')
    assert not errors,errors
    print('NumPy, validity masks, source order, cancellation and existing file protection passed.',len(sizes),'writes')
    browser.close()
