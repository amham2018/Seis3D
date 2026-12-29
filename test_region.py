"""Check bounded region access and cancellation against a NumPy source permutation."""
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


def survey(path, shuffled):
    # 591 missing cells along the eastern boundary, leaving 300009 records.
    ids = np.arange(600*501)
    ids = ids[(ids%501 != 500) | (ids//501 >= 591)]
    if shuffled:
        np.random.default_rng(350).shuffle(ids)
    records = np.zeros(len(ids), dtype=dict(
        names=['ns','dt','il','xl','values'], formats=['>u2','>u2','>i4','>i4','>4f4'],
        offsets=[114,116,188,192,240], itemsize=256))
    records['ns'], records['dt'] = 4, 2000
    records['il'], records['xl'] = ids//501+1000, ids%501+2000
    records['values'] = ids[:,None] + np.arange(4)*.25
    h = bytearray(b'C01 SYNTHETIC REGION'.ljust(3200)+bytes(400))
    for pos,v in [(3216,2000),(3220,4),(3224,5),(3228,4),(3500,256),(3502,1)]:
        h[pos:pos+2]=v.to_bytes(2,'big')
    with path.open('wb') as f:
        f.write(h)
        records.tofile(f)
    inverse = np.zeros((600,501),dtype=int)
    inverse.flat[ids]=np.arange(len(ids))+1
    return inverse[400:600,:500].ravel()


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    t=browser.new_page(viewport=dict(width=1320,height=825))
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    ev, wait=t.evaluate,t.wait_for_function
    t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    t.context.set_offline(True)
    t.reload()
    wait('D.demo')

    def snap(name):
        if os.environ.get('SEIS3D_LOG_DIR'):
            t.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

    for shuffled in (False,True):
        path=Path(folder)/('Shuffled.sgy' if shuffled else 'Ordered.sgy')
        expected=survey(path,shuffled)
        t.set_input_files('#file',path)
        t.click('#skipSegy')
        wait('name=>D.name===name&&!D.preview&&isWindow()',arg=path.name)
        ev("usePool([3,1],'prior selection');surveyPanel()")
        t.check('#stacked')
        before=ev('[D.name,D.offset,pool.map(sourceId),gatherSelection]')
        ev("$('indexBtn').click();$('cancelRegion').click()")
        assert 'Cancelled' in t.inner_text('#warning')
        start=time.perf_counter()
        t.click('#indexBtn')
        t.wait_for_selector('#loadRegion')
        index_time=time.perf_counter()-start
        for key,value in [('iy0',1400),('iy1',1599),('ix0',2000),('ix1',2500)]:
            t.fill('#'+key,str(value))
        t.fill('#ix0','')
        t.click('#loadRegion')
        assert 'existing positions' in t.inner_text('#warning')
        t.fill('#ix0','2000')
        t.click('#loadRegion')
        assert 'Missing bin at IL 1400 XL 2500' in t.inner_text('#warning')
        t.fill('#ix1','2499')
        cancel=[]
        for i in range(3):
            cancel.append(ev("""async cycle=>{
                $('loadRegion').click()
                if(cycle===1)await new Promise((resolve,reject)=>{
                    const observer=new MutationObserver(()=>{
                        if($('regionBar').value>0){
                            observer.disconnect()
                            clearTimeout(timeout)
                            resolve()
                        }
                    })
                    const timeout=setTimeout(()=>{observer.disconnect();reject(Error('No read progress'))},5000)
                    observer.observe($('regionBar'),{attributes:true})
                })
                const start=performance.now()
                $('cancelRegion').click()
                await new Promise(requestAnimationFrame)
                return Math.round(performance.now()-start)
            }"""))
            assert not t.is_disabled('#loadRegion')
            assert ev('[D.name,D.offset,pool.map(sourceId),gatherSelection]')==before
        assert '100,000' in t.inner_text('#regionSize')
        if shuffled:
            ev("$('loadRegion').scrollIntoView({block:'center'})")
            snap('cancel350')
            ev("$('loadRegion').click();closeLab();setTheme(8);surveyPanel()")
            t.check('#stacked')
            for k,v in [('iy0',1400),('iy1',1599),('ix0',2000),('ix1',2499)]:
                t.fill('#'+k,str(v))
            ev("$('loadRegion').scrollIntoView({block:'center'})")
            snap('bounds350')
        samples=[rss()]
        done=threading.Event()

        def sample():
            while not done.wait(.05):
                samples.append(rss())

        thread=threading.Thread(target=sample)
        thread.start()
        start=time.perf_counter()
        try:
            t.click('#loadRegion')
            wait('D.region&&D.count===100000&&volume')
        finally:
            done.set()
            thread.join()
        elapsed=time.perf_counter()-start
        t.wait_for_timeout(500)
        print(path.name,browser.version,dict(index_s=round(index_time,3),read_s=round(elapsed,3),
              baseline=samples[0],peak=max(samples),retained=rss(),cancel_ms=cancel),flush=True)
        np.testing.assert_array_equal(ev('D.sourceIds'),expected)
        assert ev("""D.sourceTotal===300009&&D.values.every((v,k)=>{
            const j=Math.floor(k/4),y=400+Math.floor(j/500),x=j%500
            return v===y*501+x+k%4*.25&&val(j,20)===1000+y&&val(j,21)===2000+x
        })""")
        if shuffled:
            snap('loaded350')
    assert not errors,errors
    browser.close()
