"""Offline analytic trace preview and full worker output against independent FFTs."""
import base64
import io
import json
import os
from pathlib import Path
import shutil
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


def reference(data, kind, floor):
    out=np.full(data.shape,np.nan)
    n=data.shape[-1]
    for trace,y in zip(data.reshape(-1,n),out.reshape(-1,n)):
        edges=np.flatnonzero(np.diff(np.r_[False,np.isfinite(trace),False]))
        for a,b in edges.reshape(-1,2):
            # Construct the quadrature with a two-sided Hilbert multiplier.
            x=trace[a:b].astype(float)
            m=2**int(np.ceil(np.log2(len(x))))
            h=-1j*np.sign(np.fft.fftfreq(m))
            h[m//2]=0
            z=x+1j*np.fft.ifft(np.fft.fft(x,m)*h).real[:len(x)]
            if kind==3:
                y[a:b]=z.imag
            elif kind==4:
                y[a:b]=abs(z)
            else:
                z[abs(z)<=max(abs(z).max()*floor/100,abs(x).max()*1e-10)]=np.nan
                if kind==5:
                    y[a:b]=np.angle(z,deg=True)
                elif len(x)>2:
                    step=np.angle(z[1:]*z[:-1].conj())
                    step[np.abs(abs(step)-np.pi)<1e-7]=np.nan
                    y[a+1:b-1]=(step[1:]+step[:-1])/(4*np.pi*.004)
    return out


def check_monitor(page):
    ev=page.evaluate
    assert ev("analyticBatchPlan({n:600000,count:2}).traces===1")
    assert ev("analyticBatchPlan({n:256,count:2048}).batches===1")
    if not ev('D.delta'):
        return
    page.set_viewport_size(dict(width=1440,height=900))
    ev('setTheme(0);processPanel(true,6)')
    assert '86 batches' in page.inner_text('#batchPlan')
    page.fill('#phaseFloor','3')
    page.mouse.move(1,1)
    shot('plan')
    page.click('button[onclick="applyProcess()"]')
    page.wait_for_function('batchProgress.value>=910*10')
    shot('running')
    page.click('#pauseProcessing')
    page.wait_for_function("batchMethod.textContent.startsWith('Paused')")
    done=ev('batchProgress.value')
    assert done%910==0 and done<77361
    for width,height,theme in [(1440,900,8),(1200,760,0),(1200,760,8),(390,844,0)]:
        page.set_viewport_size(dict(width=width,height=height))
        ev(f'setTheme({theme})')
        assert ev("""()=>{
          const f=document.querySelector('footer')
          return f.scrollWidth<=f.clientWidth+1&&pauseProcessing.textContent==='Resume'&&
            cancelProcessing.getBoundingClientRect().right<=innerWidth
        }""")
        assert ev('batchProgress.value')==done
        page.mouse.move(1,1)
        shot(f'paused-{width}-{theme}')
    page.set_viewport_size(dict(width=1440,height=900))
    page.click('#pauseProcessing')
    page.wait_for_function('n=>batchProgress.value>n',arg=done)
    page.click('#cancelProcessing')
    assert ev('!processor&&!processed&&!backup&&batchMonitor.hidden&&D.values.length===44559936')


def check_batches(page,shape,kind):
    # 2048 complete traces per 2 MiB. End on one trace or a partial inline.
    n=shape[-1]
    data=np.empty(shape,dtype='f4')
    rows=data.reshape(-1,n)
    t=np.arange(n)
    rows[:]=np.cos(2*np.pi*t/8+np.arange(len(rows))[:,None]*.017)
    for edge in range(2048,len(rows),2048):
        rows[edge-1,85:96]=np.nan
        rows[edge]=np.cos(2*np.pi*(.08*t+.00051*t*t))
        rows[edge,120]=np.nan
    rows[0]=0
    buf=io.BytesIO()
    np.save(buf,data)
    name=f'boundary-{kind}.npy'
    axes=dict(schema='seis3d.axes.v1',shape=shape,inline=[42,1],crossline=[20,1],vertical=[0,4,'ms'])
    page.set_input_files('#file',[
        dict(name=name,mimeType='application/octet-stream',buffer=buf.getvalue()),
        dict(name=name+'.json',mimeType='application/json',buffer=json.dumps(axes).encode())])
    page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
    ev=page.evaluate
    assert ev('volume')==(len(shape)==3)
    ev('processPanel(true,4);applyProcess()')
    page.wait_for_function('!processor&&!!processed')
    ev('window.prior={layer:processed,source:D.values,clip,pipeline,A,B,Z}')
    same="""processed===prior.layer&&backup===prior.layer&&D.values===prior.source&&
      clip===prior.clip&&pipeline===prior.pipeline&&A===prior.A&&B===prior.B&&Z===prior.Z"""
    for action in ['cancelProcessing','pauseProcessing']:
        # Request pause immediately so even a fast worker must stop at the first boundary.
        ev(f"processPanel(true,{kind});applyProcess();pauseProcessing.click()")
        page.wait_for_function("batchMethod.textContent.startsWith('Paused')")
        assert ev('batchProgress.value===2048&&'+same)
        page.click('#'+action)
        if action=='cancelProcessing':
            assert ev('!processor&&batchMonitor.hidden&&'+same)
    page.wait_for_function('!processor&&processed!==prior.layer')
    assert ev('batchMonitor.hidden&&D.values===prior.source')
    info=ev('resultMethods.get(processed).parameters.batch')
    assert info==dict(traces=2048,batches=(len(rows)+2047)//2048,bufferBytes=2**21,resultBytes=data.nbytes)
    encoded=ev("""async()=>{
      const reader=new FileReader()
      const ready=new Promise(resolve=>reader.onload=()=>resolve(reader.result.split(',')[1]))
      reader.readAsDataURL(new Blob([processed]))
      return ready
    }""")
    actual=np.frombuffer(base64.b64decode(encoded),dtype='f4').reshape(shape)
    expected=reference(data,kind,1)
    np.testing.assert_array_equal(np.isnan(actual),np.isnan(expected))
    error=actual-expected
    if kind==5:
        error=(error+180)%360-180
    assert np.nanmax(np.abs(error))<=2e-5
    ev('delete window.prior;clearProcess()')


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    page.wait_for_function('D.demo&&!D.preview')
    ev=page.evaluate
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo&&!D.preview')
    page.set_default_timeout(10000)
    for w,h,theme in [(1440,900,0),(1200,760,8),(1440,900,8),(1200,760,0)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme});processPanel(true,6)')
        page.select_option('#analyticSpan','128')
        page.fill('#phaseFloor','7')
        page.focus('#analyticPlot')
        page.keyboard.press('ArrowRight')
        assert ev('Number(analyticPlot.dataset.sample)===Z+1')
        assert 'Hz' in page.inner_text('#analyticReadout')
        assert ev('methodEditor.scrollWidth<=methodEditor.clientWidth+1')
        shot(f'instant-{w}-{theme}')
        page.click('button[data-method="5"]')
        page.select_option('#analyticSpan','64')
        page.press('#analyticPlot','End')
        assert ev('Number(analyticPlot.dataset.sample)===D.n-1')
        page.press('#analyticPlot','Home')
        assert 'Freq —' in page.inner_text('#analyticReadout')
        page.click('#analyticPlot')
        shot(f'phase-{w}-{theme}')
        page.check('#rms')
        assert 'degrees' in page.inner_text('#filterStatus')
        page.uncheck('#rms')
        page.fill('#phaseFloor','100')
        assert 'floor' in page.inner_text('#filterStatus')
        ev('closeLab()')
    check_monitor(page)
    for shape in [(6,256),(2,3,256)]:
        t=np.arange(256)
        data=np.empty(shape,dtype='f4')
        lines=data.reshape(-1,256)
        lines[0]=1.75*np.cos(2*np.pi*96*t/256+.43)
        lines[1]=np.cos(2*np.pi*(.08*t+.00051*t*t))
        lines[1,101:109]=np.nan
        lines[2]=0
        lines[3]=(-1.)**t
        lines[4]=(1+.99*np.cos(2*np.pi*t/256))*np.cos(2*np.pi*t/8+.27)
        lines[5]=np.nan
        lines[5,43:45]=[1,-2]
        lines[5,51]=3
        buf=io.BytesIO()
        np.save(buf,data)
        name='tone'+str(len(shape))+'.npy'
        axes=dict(schema='seis3d.axes.v1',shape=shape,inline=[42,1],crossline=[20,1],vertical=[0,4,'ms'])
        page.set_input_files('#file',[
            dict(name=name,mimeType='application/octet-stream',buffer=buf.getvalue()),
            dict(name=name+'.json',mimeType='application/json',buffer=json.dumps(axes).encode())])
        page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
        assert ev('volume')==(len(shape)==3)
        for kind in [3,4,5,6]:
            ev(f'processPanel(true,{kind})')
            if kind>=5:
                page.fill('#phaseFloor','7')
            if kind==6:
                page.fill('#dtp','2')
                assert 'survey interval' in page.inner_text('#filterStatus')
                page.fill('#dtp','4')
            page.click('button[onclick="applyProcess()"]')
            page.wait_for_function('!!processed')
            actual=np.array(ev('Array.from(processed)'),float).reshape(shape)
            expected=reference(data,kind,7)
            np.testing.assert_array_equal(np.isnan(actual),np.isnan(expected))
            if kind==5:
                actual=(actual-expected+180)%360-180+expected
            np.testing.assert_allclose(actual,expected,atol=2e-5,rtol=0)
            if kind==6:
                np.testing.assert_allclose(actual.reshape(-1,256)[0,1:-1],93.75,atol=2e-5)
            if kind>=5:
                ev('switchTab(1)')
                assert page.is_visible('#structureKey')
                bound=180 if kind==5 else 125
                assert ev('structuralDisplay().range')==[-bound,bound]
                if kind==5:
                    colors=ev('structuralDisplay().colors')
                    assert colors[0]==colors[-1]
                ev('toggleProcess()')
                assert not page.is_visible('#structureChoice')
                ev('toggleProcess()')
            page.click('#inspectResult')
            if kind>=5:
                with page.expect_download() as image:
                    page.click('#saveKeyed')
                assert image.value.path().read_bytes()[:8]==b'\x89PNG\r\n\x1a\n'
            with page.expect_download() as dl:
                page.click('#saveResult')
            report=json.loads(dl.value.path().read_text())
            assert 'Independent' in report['parameters']['fft']
            assert report['parameters']['batch']==dict(
                traces=6,batches=1,bufferBytes=data.nbytes,resultBytes=data.nbytes)
            if kind>=5:
                assert report['display']['range']==[-bound,bound]
                assert report['parameters']['phaseFloorPercent']==7
                assert report['unit']==('degrees' if kind==5 else 'Hz')
            ev('closeLab();clearProcess()')
    check_batches(page,(2049,256),5)
    check_batches(page,(18,257,256),6)
    print('Batch boundaries, partial tails, pause, resume and cancellation passed.')
    assert not errors,errors
    print('Offline 2D and 3D analytic signal, phase masks, centered Hz and result QC passed.')
    browser.close()
