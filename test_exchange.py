"""Browser-only exchange readers. Python generates independent synthetic fixtures."""
import os
from pathlib import Path
import shutil
import struct
import sys
import tempfile
import zipfile

import h5py
import numpy as np
from scipy.io import savemat, netcdf_file
import zarr
from playwright.sync_api import sync_playwright


def fixtures(root):
    a=np.arange(72,dtype='f').reshape(3,4,6)-13
    for name in ['cube.h5','props.h5','modern.mat']:
        with h5py.File(root/name,'w',userblock_size=512) as h:
            h.create_dataset('survey/amplitudes',data=a.T if name.endswith('.mat') else a,compression='gzip')
        if name.endswith('.mat'):
            with (root/name).open('r+b') as f:
                f.write(b'MATLAB 7.3 MAT-file')
    with zipfile.ZipFile(root/'model.epc','w') as z:
        z.writestr('obj_ContinuousProperty_1.xml','<ContinuousProperty><PathInHdfFile>/survey/amplitudes</PathInHdfFile></ContinuousProperty>')
    savemat(root/'legacy.mat',dict(amplitudes=a),do_compression=True)
    with netcdf_file(root/'cube.nc','w') as nc:
        for k,s in zip('ijt',a.shape):
            nc.createDimension(k,s)
        nc.createVariable('volume','f',('i','j','t'))[:]=a
    with zarr.ZipStore(str(root/'survey.mdio.zip'),mode='w') as store:
        zarr.group(store=store).create_dataset('data/chunked_012',data=a,chunks=(2,3,4),compressor=None)
    with zarr.ZipStore(str(root/'blosc.zip'),mode='w') as store:
        zarr.group(store=store).create_dataset('amplitude',data=a,chunks=(2,3,4))
    h=bytearray(b'dGB\1\2\0\2'+bytes(9))
    h.extend(struct.pack('<5iffiff8i6dii',0,1,0,0,0x112,0,.002,6,0,1,1,1,100,200,102,203,1,1,*([0]*8)))
    (root/'grid.cbvs').write_bytes(h+a.tobytes()+bytes(4)+b'\1BGd')
    d=bytearray(128+32*32)
    d[2:4]=b'\x80\x58'
    d[11],d[22],d[27],d[28],d[30]=32,32,1,1,0x32
    d[128:168]=struct.pack('>10I',12,2000,12,0,12,0,12,0,6,123)
    d[227]=1
    for i,v in enumerate(a.reshape(-1,6)):
        d.extend(b'\0\1\1\1'+bytes(16)+v.astype('>f').tobytes())
    (root/'shot.segd').write_bytes(d)
    (root/'log.las').write_text('~Version\nVERS. 2.0\nWRAP. NO\n~Well\nNULL. -999.25\n~Curve\nDEPT.M : depth\nGR.API : gamma\nRHOB.g/cc : density\n~ASCII\n'+
        ''.join(f'{i+1000} {35+np.sin(i/9)*12+np.cos(i/3)*4:.2f} {2.4+0.1*np.cos(i/6) if i!=50 else -999.25}\n' for i in range(150)))
    # RP66 scalar Float32 channel and two frame numbers.
    def record(flags,kind,body):
        return struct.pack('>HBB',len(body)+4,flags,kind)+body
    obj=b'\x01\x00\x02GR'
    frame=b'\x01\x00\x01F'
    records=record(128,3,b'\xf0\x07CHANNEL\x34\x13REPRESENTATION-CODE\x0f\x35\x09DIMENSION\x12\x01\x70'+obj+b'\x21\x02')
    records+=record(128,4,b'\xf0\x05FRAME\x34\x08CHANNELS\x17\x70'+frame+b'\x29\x01'+obj)
    records+=record(0,0,frame+struct.pack('>BfBf',1,5.5,2,-13.75))
    (root/'scalar.dlis').write_bytes(b'   1V1.00RECORD 8192'.ljust(80)+struct.pack('>HH',len(records)+4,0xff01)+records)
    if shutil.which('SEGYImport'):
        import subprocess
        header=bytearray(b'C01 SYNTHETIC'.ljust(3200)+bytes(400))
        for k,v in [(3216,2000),(3220,128),(3224,5),(3228,4),(3500,256),(3502,1)]:
            struct.pack_into('>H',header,k,v)
        for j in range(256):
            trace=bytearray(240)
            for k,v in [(0,j+1),(180,100+j//16),(184,200+j%16),(188,100+j//16),(192,200+j%16)]:
                struct.pack_into('>i',trace,k,v)
            struct.pack_into('>HH',trace,114,128,2000)
            header.extend(trace+(np.arange(128)+100*j).astype('>f').tobytes())
        (root/'reference.sgy').write_bytes(header)
        subprocess.run(['SEGYImport','--vdsfile',str(root/'cube.vds'),'--compression-method','None',
                        str(root/'reference.sgy')],check=True,capture_output=True)
    return a


with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
    root=Path(tmp)
    a=fixtures(root)
    b=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=b.new_page(viewport=dict(width=1320,height=800))
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    ev=page.evaluate
    page.wait_for_function('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('D.demo')
    page.set_default_timeout(10000)

    def shot(name):
        if os.getenv('SEIS3D_LOG_DIR'):
            page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'440.png'))

    for name in ['cube.h5','props.h5','modern.mat','legacy.mat','cube.nc','survey.mdio.zip','blosc.zip','grid.cbvs','shot.segd']:
        files=[root/name]
        if name=='props.h5':
            files.append(root/'model.epc')
        page.set_input_files('#file',files)
        page.wait_for_function("!!$('exchangeLoad')||!!$('warning')?.textContent")
        assert ev("!!$('exchangeLoad')"),(name,page.inner_text('#lab'),errors)
        if name=='cube.h5':
            page.select_option('#exchangeUnit','1')
            page.fill('#exDZ','2')
            shot('array')
        if name=='grid.cbvs':
            page.select_option('#exchangeUnit','3')
        if name=='shot.segd':
            ev('setTheme(8)')
            shot('shot')
        shot(name+'-setup')
        page.click('#exchangeLoad')
        page.wait_for_function("n=>D.name===n||!!$('warning')?.textContent",arg=name)
        assert ev('D.name')==name,(name,page.inner_text('#lab'))
        np.testing.assert_array_equal(ev('Array.from(D.values)'),a.ravel())
        if name in ('cube.h5','grid.cbvs','shot.segd'):
            assert abs(ev('D.dt')-2)<1e-5
        if name=='grid.cbvs':
            assert ev('[val(0,20),val(11,21)]')==[100,203]
        shot(name+'-loaded')
        print(name,'passed',flush=True)
    if (root/'cube.vds').exists():
        page.set_input_files('#file',root/'cube.vds')
        page.wait_for_selector('#exchangeLoad')
        shot('vds')
        page.click('#exchangeLoad')
        page.wait_for_function("D.name==='cube.vds'")
        np.testing.assert_array_equal(ev('Array.from(D.values)'),(np.arange(256)[:,None]*100+np.arange(128)).ravel())
        assert ev('[val(255,20),val(255,21),D.dt]')==[115,215,2]
        shot('vds-loaded')
        print('OpenVDS 2 bricks passed')
    page.set_input_files('#file',root/'scalar.dlis')
    page.wait_for_selector('#wellCurve')
    shot('dlis')
    page.click('#logPlot')
    shot('dlis-pick')
    assert '-13.75 to 5.5' in page.inner_text('#curveStats')
    ev('closeLab()')
    page.set_input_files('#file',root/'log.las')
    page.wait_for_selector('#wellCurve')
    shot('gamma')
    page.select_option('#wellCurve','1')
    ev('setTheme(0)')
    page.dispatch_event('#wellCurve','change')
    page.click('#logPlot')
    assert '1 missing' in page.inner_text('#curveStats') and 'RHOB' in page.inner_text('#logPick')
    shot('density')
    ev('closeLab()')
    before=ev('D.name')
    page.set_input_files('#file',dict(name='bad.segd',mimeType='application/octet-stream',buffer=bytes(128)))
    page.wait_for_selector('#warning:not(:empty)')
    assert ev('D.name')==before and not errors,errors
    print('LAS, DLIS and invalid record handling passed')
    b.close()
