"""Round-trip cropped RMS axes, measure process-tree RSS during streaming."""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import threading
import time

import numpy as np
from playwright.sync_api import sync_playwright
from benchmark_fold import rss


def capture(tag):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(tag+'4100.png'))


def monitor(stop, readings):
    while not stop.wait(.05):
        readings.append(rss())


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    root=Path(tmp)
    for rows in [600,1200]:
        shape=(rows,501,12)
        path=root/'grid.npy'
        values=np.lib.format.open_memmap(path,'w+',dtype='>f4',shape=shape)
        for y in range(rows):
            values[y]=np.arange(501*12).reshape(501,12)%29-14+y%7
        values[0,0,3]=np.nan
        del values
        side=root/'grid.npy.json'
        side.write_text(json.dumps(dict(schema='seis3d.axes.v1',shape=shape,
                         inline=[4000,-2],crossline=[100,3],vertical=[150,2.5,'m'])))
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        page=browser.new_page(viewport=dict(width=1500,height=900))
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        ev=page.evaluate
        page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
        page.wait_for_function('D.demo')
        ev('navigator.serviceWorker.ready.then(()=>true)')
        page.context.set_offline(True)
        page.reload()
        page.wait_for_function('D.demo')
        page.set_input_files('#file',[path,side])
        page.wait_for_function("D.name==='grid.npy'&&!D.preview&&isWindow()")
        ev("""async()=>{
          const root=await navigator.storage.getDirectory()
          window.target=await root.getFileHandle('verified.npy',{create:true})
          window.showSaveFilePicker=async()=>target
          processPanel(true)
        }""")
        page.fill('#windowRadius','2')
        page.click('#rmsFile')
        page.check('#rmsGrid')
        page.fill('#rmsFirst','2')
        page.fill('#rmsLast','9')
        if rows==600:
            capture('setup')
        stop=threading.Event()
        readings=[rss()]
        thread=threading.Thread(target=monitor,args=(stop,readings))
        start=time.perf_counter()
        thread.start()
        try:
            ev("$('rmsWrite').onclick()")
        finally:
            stop.set()
            thread.join()
        print(rows*501,'traces',round(time.perf_counter()-start,2),'s, RSS MiB baseline/peak',readings[0],max(readings),flush=True)
        assert page.is_visible('#rmsMeta'),page.inner_text('#rmsStatus')
        if rows==600:
            ev('setTheme(8)')
            capture('done')
        with page.expect_download() as dl:
            page.click('#rmsMeta')
        assert dl.value.suggested_filename=='verified.npy.json'
        js=root/'verified.npy.json'
        dl.value.save_as(js)
        axes=json.loads(js.read_text())
        assert axes['shape']==[rows,501,8] and axes['vertical']==[155,2.5,'m']
        assert axes['rms']['firstSample']==2 and axes['rms']['lastSample']==9
        with page.expect_download() as dl:
            ev("target.getFile().then(f=>download(f,'verified.npy'))")
        dest=root/'verified.npy'
        dl.value.save_as(dest)
        result=np.load(dest,mmap_mode='r')
        source=np.load(path,mmap_mode='r')
        assert result.shape==(rows,501,8)
        for i in [0,599,rows-1]:
            x=source[i].astype(float)
            gate=np.lib.stride_tricks.sliding_window_view(x,5,axis=-1)
            ref=np.sqrt(np.nanmean(gate**2,axis=-1))
            ref[np.isnan(x[:,2:10])]=np.nan
            np.testing.assert_allclose(result[i],ref,rtol=1e-5,atol=1e-6)
        del source,result
        page.click('dialog[open] .windowBar .close')
        page.set_input_files('#file',[dest,js])
        page.wait_for_function("D.name==='verified.npy'&&!D.preview")
        assert ev('[val(501,20),val(501,21),sourceId(501),verticalValue(7)]')==[3998,100,502,172.5]
        assert ev('Number.isNaN(amp(0,1))')
        if rows==600:
            ev('switchTab(0)')
            page.wait_for_timeout(250)
            capture('reopened')
        assert not errors,errors
        browser.close()
    print('RMS grid round trip passed.')
