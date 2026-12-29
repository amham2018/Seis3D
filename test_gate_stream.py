"""Original-file sample gate across a decoder window, compared with NumPy."""
import csv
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


def survey(path):
    count,n=300009,128
    boundary=192000000//(4*n+260)
    header=bytearray(b'C01 SYNTHETIC RMS'.ljust(3200)+bytes(400))
    for pos,value in [(3216,2000),(3220,n),(3224,5),(3228,4),(3500,256),(3502,1)]:
        header[pos:pos+2]=value.to_bytes(2,'big')
    records=np.zeros(count,dtype=dict(names=['ns','dt','il','xl','v'],
        formats=['>u2','>u2','>i4','>i4','>128f4'],offsets=[114,116,188,192,240],itemsize=752))
    records['ns'],records['dt']=n,2000
    records['il']=1000+np.arange(count)//501
    records['xl']=2000+np.arange(count)%501
    records['v'][:,15:21]=[999,-1,2,-3,4,999]
    gate=records['v'][:,16:20]
    gate[1]=1.5
    gate[2]=4.5
    gate[3]=[np.inf,2,np.nan,-3]
    records['v'][boundary-1]=0
    gate[boundary]=[0,0,0,20]
    gate[-1]=np.nan
    with path.open('wb') as f:
        f.write(header)
        records.tofile(f)
    a=gate.astype(np.float64)
    valid=np.isfinite(a).sum(axis=1)
    energy=np.where(np.isfinite(a),a*a,0).sum(axis=1)
    rms=np.sqrt(energy/np.where(valid,valid,1))
    rms[valid==0]=np.nan
    return boundary,valid,rms,np.sqrt(energy.sum()/valid.sum())


def measure(page,button,ready):
    samples=[rss()]
    stop=threading.Event()

    def monitor():
        while not stop.wait(.05):
            samples.append(rss())

    worker=threading.Thread(target=monitor)
    worker.start()
    start=time.perf_counter()
    try:
        page.click(button)
        page.wait_for_selector(ready,timeout=30000)
    finally:
        stop.set()
        worker.join()
    print(button,round(time.perf_counter()-start,3),'s · baseline, peak and final MiB',
          samples[0],max(samples),rss(),flush=True)


with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
    path=Path(tmp)/'RMS-reference.sgy'
    boundary,valid,rms,overall=survey(path)
    b=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=b.new_page(viewport=dict(width=1320,height=825))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev=page.evaluate
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    page.wait_for_function('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    page.set_input_files('#file',path)
    page.click('#skipSegy')
    page.wait_for_function('n=>isWindow()&&!D.preview&&D.count===n',arg=boundary)
    ev('surveyPanel()')
    page.check('#stacked')
    measure(page,'#indexBtn','#loadRegion')
    ev("closeLab();usePool([2,0],'prior selection');qc();reviewGate()")
    before=ev('[D.offset,pool.map(sourceId),gatherSelection]')

    def settings():
        for key,value in [('gateA',16),('gateB',19),('minGate',1.5),('maxGate',4.5)]:
            page.fill('#'+key,str(value))

    settings()
    page.fill('#gateB','15')
    page.click('#scanGate')
    assert 'Invalid inclusive' in page.inner_text('#warning')
    settings()
    for i in range(3):
        ms=ev("""async()=>{
            $('scanGate').click()
            await new Promise((resolve,reject)=>{
                const timer=setTimeout(()=>reject(Error('No progress')),10000)
                const observer=new MutationObserver(()=>{
                    if($('gateBar').value>0){
                        observer.disconnect();clearTimeout(timer);resolve()
                    }
                })
                observer.observe($('gateBar'),{attributes:true})
            })
            const start=performance.now()
            $('stopGate').click()
            await new Promise(requestAnimationFrame)
            return performance.now()-start
        }""")
        print('Cancel to frame',round(ms,1),'ms',flush=True)
        assert 'Cancelled' in page.inner_text('#gateResult')
        assert not page.locator('#originalGateCsv').count()
        assert ev('[D.offset,pool.map(sourceId),gatherSelection]')==before
    if os.getenv('SEIS3D_LOG_DIR'):
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/'cancel360.png')
    ev("$('scanGate').click();closeLab();setTheme(8);qc();reviewGate()")
    settings()
    measure(page,'#scanGate','#originalGateCsv')
    assert ev('[D.offset,pool.map(sourceId),gatherSelection]')==before
    assert page.locator('#gateResult td').all_text_contents()==['1','1','1','300,006']
    assert '1 zero RMS' in page.inner_text('#gateResult')
    assert '6 omitted' in page.inner_text('#gateResult')
    if os.getenv('SEIS3D_LOG_DIR'):
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/'result360.png')
    with page.expect_download() as dl:
        page.click('#originalGateCsv')
    with dl.value.path().open() as f:
        for i,row in enumerate(csv.DictReader(f)):
            assert int(row['Source trace'])==i+1 and int(row['Finite'])==valid[i]
            assert row['Source']==path.name and float(row['File RMS'])==overall
            assert row['Status']==('Empty' if not valid[i] else 'Above' if rms[i]>4.5 else 'Below' if rms[i]<1.5 else 'Within')
            assert (float(row['RMS'])==rms[i]) if valid[i] else not row['RMS']
    assert i+1==len(valid) and not errors,errors
    print(b.version,'NumPy match',i+1,'traces, boundary',boundary,'file RMS',overall)
    b.close()
