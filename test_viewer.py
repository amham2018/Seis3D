"""Run against a local server or a deployment with Python, numpy and playwright."""
import sys
import tempfile
from pathlib import Path
import shutil
import struct
import numpy as np
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/'

def fixture(file, lengths, order='>', fmt=5, sort=4, mixed=False):
    data = bytearray('C01 CHECK'.ljust(3200).encode('cp037') + bytes(400))
    for p,value in [(3216,2000),(3220,8),(3224,fmt),(3228,sort),(3500,256)]:
        struct.pack_into(order+'H',data,p,value)
    for i,n in enumerate(lengths):
        header = bytearray(240)
        for p,value in [(8,i//2+1),(12,i%2+1),(188,i//2+1),(192,i%2+1)]:
            struct.pack_into(order+'i',header,p,value)
        for p,value in [(108,100),(114,n),(116,4000 if mixed and i%2 else 2000)]:
            struct.pack_into(order+'H',header,p,value)
        data.extend(header)
        code={1:'I',2:'i',3:'h',5:'f',6:'d',8:'b',10:'I',11:'H',16:'B'}[fmt]
        values = ([0x41100000,0xc1200000,0,0x41400000] if fmt==1 else [1,-2,0,4])*2
        if fmt in (10,11,16):
            maximum = (1 << (8*struct.calcsize(code))) - 1
            values = [0,1,maximum//2+1,maximum]*2
        data.extend(struct.pack(order+str(n)+code,*values[:n]))
    file.write_bytes(data)

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    root=Path(tmp)
    browser=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
    t=browser.new_page(viewport={'width':1366,'height':850})
    t.set_default_timeout(30000)
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.goto(url)
    ev=t.evaluate
    t.wait_for_function("typeof gpu!=='undefined' && D.demo")
    assert ev('volume')
    for mode in [2,3,0]:
        t.select_option('#mode',index=mode)
        if mode==3:
            print('WebGL2 active:',ev('!!gpu'))
    def load(file):
        t.set_input_files('#file',str(file))
        if file.suffix==".sgy": t.click("#skipSegy")
        t.wait_for_function('name=>D.name===name&&!D.preview',arg=file.name)
    for order in ['<','>']:
        for fmt in [1,2,3,5,6,8]:
            f=root/f'fmt{fmt}{order==">"}.sgy'
            fixture(f,[8]*6,order,fmt)
            load(f)
            assert ev('Array.from(D.values.slice(0,4))')==[1,-2,0,4]
            assert ev('D.text.startsWith("C01 CHECK")&&volume&&originTime===100')
        for fmt,dtype in [(10,'u4'),(11,'u2'),(16,'u1')]:
            f=root/f'unsigned-{fmt}-{order==">"}.sgy'
            fixture(f,[8]*6,order,fmt)
            load(f)
            limit = np.iinfo(dtype).max
            reference = np.tile(np.array([0,1,limit//2+1,limit],dtype=dtype).astype('f4'),12)
            np.testing.assert_array_equal(ev('Array.from(D.values)'),reference)
    print('Unsigned 32-, 16- and 8-bit samples passed in both byte orders')
    f=root/'variable.sgy'
    fixture(f,[8,4,8,6])
    load(f)
    assert ev('D.variable && Number.isNaN(amp(1,4))')
    f=root/'mixed.sgy'
    fixture(f,[8]*6,mixed=True)
    load(f)
    assert ev('timingIssue&&!volume')
    for rev in [0,1,2]:
        f=root/f'legacy-{rev}.segy'
        fixture(f,[8]*6,sort=5)
        data=bytearray(f.read_bytes())
        data[3500]=rev
        for i in range(6):
            pos=3600+272*i
            data[pos+20:pos+24]=data[pos+192:pos+196]
            data[pos+188:pos+196]=bytes(8)
        if rev==2:
            struct.pack_into('>Q',data,3520,6800)
            data[3600:3600]=b' '*3200
        f.write_bytes(data)
        t.set_input_files('#file',str(f))
        t.wait_for_selector('#readSegy:enabled')
        assert f'Rev {rev} ' in t.inner_text('#layoutInfo')
        t.select_option('#geometry','2')
        t.fill('#lineByte','9')
        t.fill('#crossByte','10')
        assert t.is_disabled('#readSegy')
        t.fill('#crossByte','21')
        t.click('#readSegy')
        t.wait_for_function('name=>D.name===name&&!D.preview',arg=f.name)
        assert ev('volume&&X.length===2&&Y.length===3&&D.values[1]===-2')
    f=root/'shot.sgy'
    fixture(f,[8]*6,sort=0)
    load(f)
    assert ev('!volume&&sectionType===2')
    for method in range(5):
        ev(f'gatherPanel();$("move").value={method};gatherProcess();closeLab()')
    ev('clearProcess();switchTab(4);mapTools();binMap();closeLab()')
    ev('editPanel()')
    t.fill('#byte','201')
    t.select_option('#typ','6')
    t.fill('#replacement','123.5')
    ev('editValues()')
    assert ev('val(0,22)===123.5')
    ev('editPanel();undoEdit()')
    assert ev('val(0,22)===0')
    assert ev('peakCell((x,y)=>x===2200&&y===1800?10:0,2199,1799,2201,1801,2200,1800)===10')
    a=np.arange(4*5*32,dtype='f').reshape(4,5,32)
    # Primary NPZ loads must decode the selected member, including byte order.
    for name,save in [('stored',np.savez),('deflated',np.savez_compressed)]:
        archive = root/(name+'.npz')
        save(archive,other=np.zeros_like(a),**{name:a.astype('>f4')})
        t.set_input_files('#file',archive)
        t.select_option('#entry',label=name+'.npy')
        t.click('button[onclick="unpack()"]')
        t.wait_for_function('name=>D.name===name&&!D.preview',arg=name+'.npy')
        assert ev('volume && !D.dt')
        np.testing.assert_array_equal(ev('Array.from(D.values)'),a.ravel())
    raw = root/'section.raw'
    a.astype('>i2').tofile(raw)
    t.set_input_files('#file',raw)
    t.select_option('#rawtype',label='>i2')
    t.fill('#dims','19,32')
    t.click('button[onclick="rawArray()"]')
    assert 'file size' in t.inner_text('#warning')
    t.fill('#dims','20,32')
    t.click('button[onclick="rawArray()"]')
    t.wait_for_function("D.name==='section.raw.npy'&&!D.preview")
    assert ev('!volume && !D.dt && D.count===20')
    np.testing.assert_array_equal(ev('Array.from(D.values)'),a.ravel())
    print('Stored and deflated NPZ members and big-endian raw line passed')
    np.save(root/'cube.npy',a)
    load(root/'cube.npy')
    ev('qc();closeLab();queryPanel()')
    t.fill('#to0','10')
    ev('filterTraces();exportPanel()')
    t.fill('#exportDt','2000')
    for button,name in [('NumPy','slice.npy'),('SEG-Y IEEE','ieee.sgy'),('SEG-Y IBM','ibm.sgy'),('Save .s3dc','session.s3dc')]:
        with t.expect_download() as result:
            t.get_by_text(button,exact=True).last.click()
        result.value.save_as(root/name)
    ev('closeLab()')
    for file in ['slice.npy','ieee.sgy','ibm.sgy']:
        load(root/file)
        assert np.allclose(ev('Array.from(D.values)'),a.flatten()[:320])
    t.set_input_files('#file',str(root/'session.s3dc'))
    t.wait_for_function('D.name==="cube.npy"')
    ev('processPanel()')
    t.fill('#agc','20')
    ev('applyProcess()')
    t.wait_for_function('!!processed')
    ev('spectrum()')
    for k in range(4):
        ev(f"$('spec').value={k};drawSpec()")
    ev('closeLab();linePanel();makeLine()')
    np.savez_compressed(root/'mask.npz',prob=np.ones_like(a))
    ev('mlPanel()')
    t.set_input_files('#layer',str(root/'mask.npz'))
    ev('applyLayer()')
    t.wait_for_selector('#entry')
    ev('unpack()')
    t.wait_for_function('!!overlayData')
    t.wait_for_function('navigator.serviceWorker.ready.then(()=>true)')
    t.context.set_offline(True)
    t.reload()
    t.wait_for_function('D.demo')
    assert not errors, errors
    print('Reader, geometry, rendering, processing, export, cache, overlay and offline checks passed.')
    browser.close()
