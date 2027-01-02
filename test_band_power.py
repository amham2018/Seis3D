"""Check the per-trace positive-frequency power share against a two-sided DFT."""
import csv
import io
import json
import os
from pathlib import Path
import shutil
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def check_band(page, data, rate, unit, lower, upper, first=0, last=None):
    ev=page.evaluate
    array=data.reshape(-1,data.shape[-1]).astype(float)
    if last is None:
        last=array.shape[1]-1
    gate=array[:,first:last+1]
    n=gate.shape[1]
    size=1<<(n-1).bit_length()
    bins=np.abs(np.fft.fftfreq(size,d=1/rate))
    keep=(bins>0)&(bins>=lower)&(bins<=upper)
    tapered=(gate-gate.mean(axis=1,keepdims=True))*np.hanning(n)
    power=np.abs(np.fft.fft(tapered,n=size))**2
    total=power[:,1:].sum(axis=1)
    expected=np.divide(100*power[:,keep].sum(axis=1),total,
                       out=np.full(len(array),np.nan),where=total>0)
    ev('signalReview()')
    page.wait_for_selector('#sdResults')
    page.check('#sdBand')
    for key,value in [('Lo',first),('Hi',last),('From',lower),('To',upper)]:
        page.fill('#sd'+key,str(value))
    page.click('#sdRun')
    page.wait_for_selector('#sdResults')
    with page.expect_download() as dl:
        page.click('#sdCsv')
    with dl.value.path().open() as f:
        rows=list(csv.DictReader(f))
    actual=np.array([float(row['band_percent'] or 'nan') for row in rows])
    np.testing.assert_allclose(actual,expected,atol=1e-8,rtol=0,equal_nan=True)
    assert [int(r['trace']) for r in rows]==list(range(1,len(array)+1))
    assert all(r['band_unit']==unit for r in rows)
    with page.expect_download() as dl:
        page.click('#sdJson')
    band=json.loads(dl.value.path().read_text())['band']
    assert band['eligible']==np.isfinite(expected).sum()
    assert band['unit']==unit and band['size']==size
    assert band['firstBin']==np.flatnonzero(keep)[0]
    assert band['lastBin']==np.flatnonzero(keep[:size//2+1])[-1]
    np.testing.assert_allclose(band['meanPercent'],np.nanmean(expected),atol=1e-8,rtol=0)
    print('Band',lower,upper,unit,'eligible',band['eligible'],'of',len(rows),
          'max abs error',np.nanmax(abs(actual-expected)),flush=True)
    return expected


def run():
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        page=browser.new_page(viewport=dict(width=1440,height=900))
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        ev,wait=page.evaluate,page.wait_for_function
        page.goto(sys.argv[1].split('#')[0]+'#delta')
        wait('D.delta&&!D.preview')
        ev('navigator.serviceWorker.ready.then(()=>true)')
        page.context.set_offline(True)
        page.reload()
        wait('D.delta&&!D.preview')
        page.set_default_timeout(15000)

        def snap(key):
            if os.getenv('SEIS3D_LOG_DIR'):
                page.mouse.move(1,1)
                page.wait_for_timeout(100)
                page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(key+'.png'))

        ev('signalReview()')
        page.wait_for_selector('#sdResults')
        page.check('#sdBand')
        page.fill('#sdLo','80')
        page.fill('#sdHi','207')
        page.fill('#sdFrom','15')
        page.fill('#sdTo','35')
        page.click('#sdRun')
        page.wait_for_selector('#sdResults',timeout=40000)
        assert ev('sdLayer.selectedIndex===4&&sdPlot.selectedIndex===1')
        for width,height,theme in [(1440,900,0),(1200,760,8),(1440,900,8),(1200,760,0)]:
            page.set_viewport_size(dict(width=width,height=height))
            ev(f'setTheme({theme})')
            page.select_option('#sdSort',index=0)
            page.select_option('#sdPlot',index=1)
            page.click('#sdMap',position=dict(x=248,y=92))
            old=ev('sdTrace.textContent')
            page.press('#sdMap','ArrowRight')
            assert ev('sdTrace.textContent')!=old
            assert ev("signalDesk.scrollWidth<=signalDesk.clientWidth+1")
            snap(f'band-{width}-{theme}')
            page.select_option('#sdSort',index=4)
            page.select_option('#sdPlot',index=0)
            snap(f'rank-{width}-{theme}')
        page.fill('#sdTo','126')
        page.click('#sdRun')
        assert page.is_disabled('#sdCsv') and '125' in page.inner_text('#sdStatus')
        page.fill('#sdTo','15.01')
        page.click('#sdRun')
        assert 'No positive' in page.inner_text('#sdStatus')
        page.uncheck('#sdBand')
        page.click('#sdRun')
        page.wait_for_selector('#sdResults')
        assert ev('sdBandColumn.hidden&&sdLayer.selectedIndex!==4&&sdSort.selectedIndex===0')
        page.click('#sdClose')

        y,x,z=np.ogrid[:10,:12,:109]
        a=(np.sin(2*np.pi*(4+y)*z/96)+.5*np.cos(2*np.pi*(11+x)*z/96)+
           .7*(-1.)**z+3).astype('f4')
        a[0,0]=2
        a[0,1,37]=np.nan
        a[2,3,0]=np.nan
        a[3,4]=0
        for axis,step,unit in [('ms',4,'Hz'),('m',2,'cycles/m')]:
            buf=io.BytesIO()
            np.save(buf,a)
            axes=dict(schema='seis3d.axes.v1',shape=a.shape,inline=[500,-2],
                      crossline=[300,-3],vertical=[0,step,axis])
            name=axis+'.npy'
            page.set_input_files('#file',[
                dict(name=name,mimeType='application/octet-stream',buffer=buf.getvalue()),
                dict(name=name+'.json',mimeType='application/json',buffer=json.dumps(axes).encode())])
            wait('name=>D.name===name&&!D.preview&&volume',arg=name)
            rate=250 if axis=='ms' else .5
            expected=check_band(page,a,rate,unit,rate/8,rate/2,6,101)
            assert 'Band excluded' in page.inner_text('#sdDetail')
            page.locator('#sdRows tr').nth(1).click()
            assert 'finite gate' in page.inner_text('#sdDetail')
            for order,func in [(4,np.nanargmax),(5,np.nanargmin)]:
                page.select_option('#sdSort',index=order)
                j=ev('Number(sdRows.firstChild.dataset.j)')
                assert abs(expected[j]-expected[func(expected)])<1e-8
            page.click('#sdOpen')
            assert ev('trace===Number('+str(j)+')&&tab===5')
        assert not errors,errors
        browser.close()


if __name__=='__main__':
    run()
