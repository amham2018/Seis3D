"""Offline layer QC, report export and independent distribution checks."""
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


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=880))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/').split('#')[0]+'#nordbank')
    page.wait_for_function('D.demo')
    ev=page.evaluate
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    page.set_default_timeout(10000)
    for kind,theme,w,h in [(16,0,1440,880),(18,8,1200,760)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev(f'setTheme({theme});processPanel(true,{kind})')
        if kind==18:
            page.fill('#minBins','9')
        page.click('button[onclick="applyProcess()"]')
        page.wait_for_function('!!processed')
        if kind==18:
            page.click('#rawLayer')
        page.click('#inspectResult')
        page.wait_for_selector('#saveResult:enabled')
        assert ev("document.querySelectorAll('#frequencyBars span').length===64")
        assert ev("()=>{const b=document.querySelector('.windowBody');return b.scrollWidth<=b.clientWidth}")
        shot('qc420'+str(kind))
        with page.expect_download() as saved:
            page.click('#saveResult')
        report=json.loads(saved.value.path().read_text())
        assert report['method']==ev(f'attributeNames[{kind}]')
        assert report['layer']=='B' and report['parameters']['radius']==8
        assert report['scope']['traces']==22176
        stats=report['statistics']
        if kind==18:
            assert 'display' not in report
            assert not page.is_visible('#saveKeyed') and page.is_visible('#resultKeyNote')
            assert report['parameters']['minBins']==9
            assert stats['emptyTraces']==132*168-130*166
            assert stats['missing']==stats['emptyTraces']*320
        assert sum(stats['bins'])==stats['valid']
        assert stats['total']==22176*320==stats['valid']+stats['missing']
        assert stats['above']==ev('backup.reduce((n,v)=>n+(Math.abs(v)>newClip),0)')
        assert ev('D.name') not in str(report)
        ev('closeLab();clearProcess()')
        assert ev('inspectResult.hidden')
    for values in [[1,2,None,-4,6,6,None,None,None], [3]*9, [None]*9]:
        s=ev("a=>resultDistribution(Float32Array.from(a,v=>v??NaN),3,4,()=>true)",values)
        a=np.asarray(values,float)
        x=a[np.isfinite(a)]
        assert s['emptyTraces']==np.isnan(a.reshape(-1,3)).all(axis=1).sum()
        assert s['above']==(np.abs(x)>4).sum()
        if x.size:
            np.testing.assert_allclose([s['mean'],s['stdDev'],s['rms']],[x.mean(),x.std(),np.sqrt((x*x).mean())])
            if x.min()!=x.max():
                np.testing.assert_array_equal(s['bins'],np.histogram(x,64)[0])
            else:
                assert s['bins'][0]==9
        else:
            assert s['mean'] is None and s['valid']==0
    assert ev('async()=>await resultDistribution(new Float32Array(600000),3,1,p=>p===0)===null')
    assert not errors,errors
    print('Offline layer B reports, thresholds, NumPy statistics, empty gates and cancellation passed.')
    browser.close()
