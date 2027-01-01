"""Calibrated signed slope, independent plane checks and actual PNG pixels."""
import base64
import io
import json
import shutil
import sys

import numpy as np
from playwright.sync_api import sync_playwright


def planes(kind):
    y,x,t=np.ogrid[:19,:91,:145]
    slope=np.where(x<28,-1,np.where(x<52,0,1))
    u=t-slope*(y-9 if kind==14 else x-45)
    a=np.broadcast_to(np.sin(.42*u)+.38*np.cos(.85*u),(19,91,145)).astype('f4')
    a[:,78:85]=np.nan
    return a


def pixels():
    return ev("""[10,40,65,81].map(x=>Array.from(c.getImageData(
        Math.floor(87+(x+.5)*(W-144)/91),Math.floor(67.5+66.5*(L-135)/145),1,1).data))""")


def export_png(button,axis):
    with page.expect_download() as download:
        page.click(button)
    assert download.value.suggested_filename==f'Seis3D-{axis}-slope.png'
    encoded=base64.b64encode(download.value.path().read_bytes()).decode()
    return ev("""async png=>{
      const img=new Image()
      img.src='data:image/png;base64,'+png
      await img.decode()
      const out=document.createElement('canvas')
      out.width=img.width;out.height=img.height
      const g=out.getContext('2d')
      g.drawImage(img,0,0)
      const ratio=img.width/W
      const bars=[14,W-132,W-104].map(x=>Array.from(g.getImageData(
        Math.floor(x*ratio),Math.floor((L+35)*ratio),1,1).data))
      return [ratio,img.height-(L*ratio),bars]
    }""",encoded)


with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=900))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    ev,wait=page.evaluate,page.wait_for_function
    url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/'
    page.goto(url.split('#')[0]+'#nordbank')
    wait('D.demo&&!D.preview')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo&&!D.preview')
    page.set_default_timeout(12000)
    for kind,unit,step,axis in [(14,'ms',4,'inline'),(15,'m',2.5,'crossline')]:
        data=planes(kind)
        buf=io.BytesIO()
        np.save(buf,data)
        name=axis+'.npy'
        axes=dict(schema='seis3d.axes.v1',shape=data.shape,inline=[100,2],crossline=[300,3],vertical=[0,step,unit])
        page.set_input_files('#file',[
            dict(name=name,mimeType='application/octet-stream',buffer=buf.getvalue()),
            dict(name=name+'.json',mimeType='application/json',buffer=json.dumps(axes).encode())])
        wait('name=>D.name===name&&!D.preview&&volume',arg=name)
        ev("A=9;B=10;Z=66;sectionType=0;switchTab(1);setStyle(0);$('gain').value=165;$('flip').checked=true;setPalette(1)")
        ev(f'processPanel(true,{kind})')
        page.fill('#slopeLag','2')
        ev('applyProcess()')
        wait('!processor&&!!processed')
        np.testing.assert_allclose(ev('[10,40,65].map(x=>amp(at(x,9),66))'),[-1,0,1],atol=1e-6)
        assert ev('Number.isNaN(amp(at(81,9),66))')
        initial=ev('structuralDisplay()')
        assert initial['range']==[-2,2] and initial['rangeSource']=='search limit'
        assert initial['verticalRange']==[-2*step,2*step]
        assert initial['verticalUnit']==unit+'/bin' and initial['axis']=='increasing '+axis
        assert initial['gainPercent'] is None and not initial['reversed']
        full=pixels()
        expected=[[20,42,97,255],[248,247,239,255],[98,29,54,255],[153,153,164,255]]
        page.select_option('#slopeRange','0.5')
        assert pixels()==expected,(pixels(),kind)
        assert full[1]==expected[1] and full[3]==expected[3] and full[0]!=expected[0] and full[2]!=expected[2]
        ev('setSceneMode(4)')
        assert f'Shift ({unit}/bin) -{step}' in page.inner_text('#linkedReadout')
        assert 'Clipped' in page.inner_text('#slopeStatus')
        key=ev('locatorCache.key')
        page.select_option('#slopeRange','0')
        assert ev('locatorCache.key')!=key
        ev('B=81;paint()')
        assert page.inner_text('#slopeStatus')=='Cursor blank' and not page.is_visible('#slopeMark')
        ev('B=65;setSceneMode(2)')
        assert f'Shift ({unit}/bin) {step}' in page.inner_text('#linkedReadout')
        ev('toggleProcess()')
        assert not page.is_visible('#structureChoice') and ev("flip.checked&&gain.value==='165'&&palette.selectedIndex===1")
        ev('toggleProcess();setSceneMode(4)')
        page.uncheck('#fixedStructure')
        assert ev("structuralDisplay().reversed&&!amplitudeTools.hidden")
        page.check('#fixedStructure')
        page.select_option('#slopeRange','0.5')
        for width,height,theme in [(1440,900,0),(1200,760,8),(1440,900,8),(1200,760,0)]:
            page.set_viewport_size(dict(width=width,height=height))
            ev(f'setTheme({theme})')
            assert ev('structureKey.scrollWidth<=structureKey.clientWidth+1')
        page.click('#inspectResult')
        page.wait_for_selector('#saveKeyed:visible')
        with page.expect_download() as saved:
            page.click('#saveResult')
        report=json.loads(saved.value.path().read_text())
        view=report['display']
        assert view['range']==[-.5,.5] and view['rangeSource']=='user' and view['unit']=='samples/bin'
        assert view['verticalRange']==[-step/2,step/2]
        assert view['missingRGB']==expected[3][:3]
        counts=report['statistics']['outsideSlopeScale']
        assert counts['below']==ev('processed.filter(x=>x<-.5).length')>0
        assert counts['over']==ev('processed.filter(x=>x>.5).length')>0
        bars=[expected[k] for k in [0,2,3]]
        assert export_png('#saveKeyed',axis)==[1,78,bars]
        ev('closeLab();imagePanel()')
        page.check('#imageKey')
        page.select_option('#imageScale','2')
        assert export_png('#writeImage',axis)==[2,156,bars]
        ev('switchTab(1);setStyle(1)')
        assert ev('structuralDisplay()===null&&structureKey.hidden')
        ev("clearProcess()")
        print(axis,unit,counts,'signed pixels and both PNG paths passed',flush=True)
    assert not errors,errors
    browser.close()
