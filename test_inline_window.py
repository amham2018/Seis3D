"""Complete inline groups in an offline annotated NPY survey."""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    path=Path(folder)/'Shelf.npy'
    side=path.with_suffix('.npy.json')
    shape=(601,501,48)
    cube=np.lib.format.open_memmap(path,'w+',dtype='f4',shape=shape)
    x,z=np.ogrid[:501,:48]
    for i in range(601):
        t=z-3*np.sin(x/60+i/110)-2*np.cos(i/40)-3*(x>230+i/10)
        cube[i]=np.sin(t*1.15)*np.cos(t*.24)+.32*np.sin(t*.6+x*.025)
    cube[-1,0,4]=np.nan
    cube.flush()
    side.write_text(json.dumps(dict(schema='seis3d.axes.v1',shape=shape,
        inline=[2000,-2],crossline=[100,3],vertical=[150,2.5,'m'])))
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport=dict(width=1440,height=880))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    wait,ev=page.wait_for_function,page.evaluate
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo')
    page.set_input_files('#file',[path,side])
    wait("D.name==='Shelf.npy'&&!D.preview")
    assert ev('!volume&&D.count===300000')
    page.click('#inlineWindow')
    for page_id,(start,end) in enumerate([(0,300),(300,601)]):
        if page_id:
            page.click('#status button:text("Next")')
        wait('n=>!D.preview&&volume&&D.offset===n',arg=start*501)
        assert ev('[Y.length,X.length,D.count,verticalValue(4),tab]')==[end-start,501,(end-start)*501,160,0]
        assert ev('[Y[0],Y.at(-1),X[0],X.at(-1)]')==[2000-2*(end-1),2000-2*start,100,1600]
        for i,j in [(start,500),(end-1,0),(start+58,188)]:
            k=ev('([a,b])=>at(b,a)',[end-1-i,j])
            assert ev('k=>sourceId(k)',k)==i*501+j+1
            samples=ev('k=>Array.from(D.values.slice(k*48,k*48+48))',k)
            np.testing.assert_array_equal(np.array(samples,dtype=float),cube[i,j])
        if os.getenv('SEIS3D_LOG_DIR'):
            if page_id:
                ev('setTheme(8)')
            page.wait_for_timeout(400)
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'group{page_id}.png')
        print('Verified inlines',start,end-1,flush=True)
    assert page.is_disabled('#status button:text("Next")')
    page.click('#status button:text("Previous")')
    wait('volume&&!D.preview&&D.offset===0')
    page.click('#inlineWindow')
    wait('!volume&&!D.preview&&D.count===300000')
    page.fill('#firstTrace','150302')
    page.click('#status button:text("Go")')
    wait('!D.preview&&D.offset===150301')
    page.click('#inlineWindow')
    wait('volume&&!D.preview&&D.offset===150300')
    assert not errors,errors
    browser.close()
