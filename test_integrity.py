"""Run with python test_integrity.py [local URL] using numpy, playwright and Chromium."""
import sys,struct,tempfile,shutil
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as folder,sync_playwright() as p:
    root=Path(folder)
    b=p.chromium.launch(executable_path=shutil.which('chromium'))
    t=b.new_page()
    t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    t.wait_for_function('D?.demo')
    t.set_default_timeout(10000)
    errors=[]
    t.on('pageerror',lambda e:errors.append(e.stack))
    t.click('#quickWig')
    # Count solid interior pixels in the rendered demo, independently of style state.
    def colors():
        return t.evaluate("""()=>{
            const d=c.getImageData(0,0,cv.width,cv.height).data
            let red=0,blue=0
            for(let i=0;i<d.length;i+=4){
                if(d[i]===255&&d[i+1]===120&&d[i+2]===105)red++
                if(d[i]===92&&d[i+1]===186&&d[i+2]===255)blue++
            }
            return [red>100,blue>100]
        }""")
    t.locator('#strength').press('End')
    for mode,expected in [('1',[False,False]),('3',[True,False]),('4',[False,True]),('5',[True,True])]:
        t.select_option('#lobeMode',mode)
        assert colors()==expected,mode
    t.locator('#strength').press('Home')
    assert colors()==[False,False]
    t.locator('#stroke').press('ArrowRight')
    t.reload()
    t.wait_for_function('D.demo')
    assert t.evaluate('strokeSize===1.25')
    def inspect(f):
        print(f.name,flush=True)
        if f.name=='tie.su':
            t.set_input_files('#file',str(f))
            t.wait_for_function("document.querySelector('#status').textContent.includes('Ambiguous SU')")
            assert t.evaluate("D.name==='be.su'")
            t.select_option('#suOrder','be')
        t.set_input_files('#file',str(f))
        if f.suffix=='.sgy': t.click('#skipSegy')
        t.wait_for_function('s=>D.name===s&&!D.preview',arg=f.name)
        result=t.evaluate("""()=>{
            qc()
            const r={dt:D.dt,first:D.values[0],volume,sx:val(0,11),shot:val(0,1),rms:stats[0],issues}
            $('lab').close()
            return r
        }""")
        if f.suffix=='.su':
            assert not result['volume']
            assert result['first']==1
            if f.name in ('le.su','be.su','tie.su'):
                assert result['sx']==1234 and result['shot']==10
                assert result['dt']==(1.024 if f.name=='tie.su' else 2)
            if f.name=='tie.su':
                t.select_option('#suOrder','')
            if f.name=='le.su':
                t.evaluate("surveyPanel();$('stacked').checked=true;mapGeometry()")
                assert t.evaluate('volume&&X.length===2&&Y.length===2')
            if f.name in ('axes.su','le.su'):
                with t.expect_download() as download:
                    t.evaluate("exportPanel();exportData('sgy')")
                raw=download.value.path().read_bytes()
                assert struct.unpack_from('<ii',raw,3600+188)==((10,20) if f.name=='le.su' else (0,0))
                t.evaluate("closeLab()")
        elif f.name=='conflict.sgy':
            assert result['issues']['Binary / trace interval conflict']==list(range(4))
            assert result['dt']==0 and not result['volume']
            with t.expect_download() as download:
                t.evaluate('report()')
            assert 'Binary / trace interval conflict,4,"1 2 3 4",Loaded dataset,1,4,4,4' in download.value.path().read_text()
            t.set_input_files('#file',str(f))
            t.click('#segySettings summary')
            t.fill('#sampleInterval','2000')
            t.click('#readSegy')
            t.wait_for_function('D.dt===2&&D.intervalConflicts===4&&volume')
        elif f.name=='line.npy':
            assert result['rms']==1
            assert list(result['issues'].values())==[[1],[0],[4]]
        elif f.name=='cube.npy':
            assert result['volume']
        elif f.name=='limit.npy':
            assert result['first']==float(np.finfo('f').max)
    for name,endian,n,dt in [('le.su','<',8,2000),('be.su','>',8,2000),('tie.su','>',257,1024),('conflict.sgy','>',8,4000)]:
        data=bytearray()
        if name.endswith('sgy'):
            data=bytearray(b' '*3200+bytes(400))
            for pos,v in [(3216,2000),(3220,n),(3224,5),(3500,256),(3502,1)]:
                struct.pack_into('>H',data,pos,v)
        for j in range(4):
            h=bytearray(240)
            for pos,v in [(8,10+j),(72,12340),(188,10+j//2),(192,20+j%2)]:
                struct.pack_into(endian+'i',h,pos,v)
            struct.pack_into(endian+'h',h,70,-10)
            struct.pack_into(endian+'HH',h,114,n,dt)
            data+=h+struct.pack(endian+'f',1.)*n
        f=root/name
        f.write_bytes(data)
        inspect(f)
    for name in ['line.su','axes.su']:
        data=bytearray()
        for j in range(4):
            h=bytearray(240)
            struct.pack_into('<i',h,20,100+j)
            struct.pack_into('<HH',h,114,8,2000)
            if name=='axes.su': struct.pack_into('<ff',h,188,12.5+j//2,100+j%2)
            data+=h+struct.pack('<8f',*([1.]*8))
        f=root/name
        f.write_bytes(data)
        inspect(f)
    for name,a in [('line',[[1,np.nan],[0,0],[1,1],[1,1],[20,20]]),('cube',np.ones((2,3,8))),('limit',[[np.finfo('f').max,1]])]:
        f=root/(name+'.npy')
        np.save(f,np.asarray(a,dtype='f'))
        inspect(f)
    assert not errors,errors
    print('Wiggle pixels, SU, timing override, header QC and array checks passed')
    b.close()
