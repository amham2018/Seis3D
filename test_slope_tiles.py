"""Offline slope alignment, tile seams, rejection counts and source order."""
import base64
import io
import json
import os
from pathlib import Path
import shutil
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def fixture():
    y,x,t=np.ogrid[:51,:53,:224]
    u=t+.7*y-1.1*x
    a=(np.sin(.42*u)+.38*np.cos(.85*u)).astype('f4')
    a[5,6,92:95]=np.nan
    a[4,8]=0
    a[22:26,23:27]=np.random.default_rng(42).normal(size=(4,4,224))
    a[11:14,8:11]=(-1.)**(t+y[11:14]+x[:,8:11])
    a[33:39,33:39]=np.sin((t+2*y-2*x)*.56)[33:39,33:39]
    return a


def reference(data,axis):
    # Both file axes descend. Work in ascending spatial order, each gate
    # independently centered and normalized, without running sums.
    cube=np.moveaxis(data,axis,0)[::-1].astype(float)
    out=np.full_like(cube,np.nan)
    counts=dict(neighbors=2*cube[0].size,edges=20*cube[1:-1].shape[0]*cube.shape[1],
                invalid=0,weak=0,limit=0,ambiguous=0,flat=0)

    def normalize(row,h):
        g=np.lib.stride_tricks.sliding_window_view(row,17,axis=-1)[:,2+h:row.shape[-1]-18+h]
        centered=g-g.mean(axis=-1,keepdims=True)
        norm=np.linalg.norm(centered,axis=-1,keepdims=True)
        return np.divide(centered,norm,out=np.full_like(centered,np.nan),where=norm>0)

    for i in range(1,len(cube)-1):
        middle=normalize(cube[i],0)
        score=np.stack([np.minimum((normalize(cube[i-1],-h)*middle).sum(-1),
                                   (normalize(cube[i+1],h)*middle).sum(-1)) for h in range(-2,3)])
        best=score.argmax(0)
        peak=score.max(0)
        valid=np.ones_like(best,bool)

        def reject(reason,mask):
            counts[reason]+=int((valid&mask).sum())
            valid[mask]=False

        reject('invalid',~np.isfinite(peak))
        reject('weak',peak<.65)
        reject('limit',(best==0)|(best==4))
        reject('ambiguous',((abs(np.arange(5)[:,None,None]-best)>1)&(score>=peak-.01)).any(0))
        l=np.take_along_axis(score,np.maximum(0,best-1)[None],axis=0)[0]
        r=np.take_along_axis(score,np.minimum(4,best+1)[None],axis=0)[0]
        curve=2*peak-l-r
        reject('flat',curve<=1e-6)
        out[i,:,10:-10][valid]=best[valid]-2+.5*(r-l)[valid]/curve[valid]
    return np.moveaxis(out[::-1],0,axis),counts


def shot(name):
    if os.getenv('SEIS3D_LOG_DIR'):
        page.mouse.move(1,1)
        page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=900))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev,wait=page.evaluate,page.wait_for_function
    url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/'
    page.goto(url.split('#')[0]+'#delta')
    wait('D.delta&&!D.preview')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.delta&&!D.preview')
    page.set_default_timeout(14000)
    for w,h,theme,kind in [(1440,900,0,14),(1200,760,8,15),(1440,900,8,14),(1200,760,0,15)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme});processPanel(true,{kind})')
        assert page.input_value('#slopeLag')=='2' and '108 tiles' in page.inner_text('#batchPlan')
        page.fill('#slopeLag','4')
        assert page.is_visible('#slopeBudget')
        page.fill('#slopeLag','2')
        page.fill('#slopeSample','8')
        assert 'trace end' in page.inner_text('#slopeCaption') and ev('Z===130')
        page.click('#slopeReset')
        before=page.inner_text('#slopeCaption')
        if kind==14:
            assert '0.0279 samples/bin' in before,before
        page.press('#slopePlot','End')
        assert 'Trial 2 samples/bin' in page.inner_text('#slopeCaption')
        page.press('#slopePlot','Enter')
        assert page.inner_text('#slopeCaption')==before
        if kind==15:
            page.press('#slopePlot','Home')
        assert page.locator('#methodEditor').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        shot(f'preview-{w}-{theme}')
        ev('applyProcess()')
        wait('batchProgress.value>=784*2')
        page.click('#pauseProcessing')
        wait("batchState.textContent==='Paused'")
        assert ev(f'batchLabel.textContent===attributeNames[{kind}]&&batchProgress.max===77361')
        assert ev("document.querySelector('footer').scrollWidth<=innerWidth+1")
        shot(f'paused-{w}-{theme}')
        page.click('#cancelProcessing')
        assert ev('!processed&&!processor&&batchMonitor.hidden')

    data=fixture()
    buf=io.BytesIO()
    np.save(buf,data)
    axes=dict(schema='seis3d.axes.v1',shape=data.shape,inline=[440,-2],crossline=[750,-3],vertical=[-12,4,'ms'])
    page.set_input_files('#file',[
        dict(name='Plane.npy',mimeType='application/octet-stream',buffer=buf.getvalue()),
        dict(name='Plane.npy.json',mimeType='application/json',buffer=json.dumps(axes).encode())])
    wait("D.name==='Plane.npy'&&!D.preview&&volume")
    ev('A=45;B=46;Z=93;switchTab(0)')
    for kind in (14,15):
        ev(f'processPanel(true,{kind})')
        page.fill('#slopeLag','2')
        assert 'gap or no variance' in page.inner_text('#slopeCaption')
        page.fill('#slopeSample','150')
        caption=page.inner_text('#slopeCaption')
        if kind==15:
            ev('window.prior=processed;applyProcess();pauseProcessing.click()')
            wait("batchState.textContent==='Paused'")
            page.click('#cancelProcessing')
            assert ev('processed===prior&&backup===prior&&!processor')
            ev(f'processPanel(true,{kind})')
            page.fill('#slopeLag','2')
        ev('applyProcess();pauseProcessing.click()')
        wait("batchState.textContent==='Paused'")
        assert ev('batchProgress.value')==46*46
        page.click('#pauseProcessing')
        wait('!processor&&!!processed')
        encoded=ev("""async()=>{
          const reader=new FileReader()
          const ready=new Promise(resolve=>reader.onload=()=>resolve(reader.result.split(',')[1]))
          reader.readAsDataURL(new Blob([processed]))
          return ready
        }""")
        actual=np.frombuffer(base64.b64decode(encoded),dtype='f4').reshape(data.shape)
        expected,counts=reference(data,kind-14)
        np.testing.assert_array_equal(np.isnan(actual),np.isnan(expected))
        np.testing.assert_allclose(actual,expected,atol=1e-6,rtol=1e-6)
        assert f'{expected[5,6,150]:.4f} samples/bin' in caption,caption
        page.click('#inspectResult')
        with page.expect_download() as download:
            page.click('#saveResult')
        report=json.loads(download.value.path().read_text())
        params=report['parameters']
        assert report['engine']=='CPU' and params['batch']['bufferBytes']<=2**21
        assert params['batch']['batches']==4 and params['slopeQC']==counts
        assert counts["ambiguous"]>0 and sum(counts.values())==report['statistics']['missing']
        assert page.is_visible('#slopeCounts') and params['minimumCorrelation']==.65
        ev('closeLab()')
        print(kind,'all samples matched',counts,flush=True)
    assert not errors,errors
    browser.close()
