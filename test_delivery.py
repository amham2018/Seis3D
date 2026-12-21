"""Check local conversion, row order, evidence and printed report."""
from pathlib import Path
import tempfile, json, shutil, sys
import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
from openzgy.api import ZgyWriter, ZgyReader, ZgyCompressFactory, UnitDimension, SampleDataType
from playwright.sync_api import sync_playwright
from deliverable import convert

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    cube = np.arange(48,dtype='f').reshape(2,3,8)
    with ZgyWriter(str(root/'a.zgy'),size=cube.shape,annotstart=(100,200),annotinc=(1,2)) as z:
        z.write((0,0,0),cube)
    cube.astype('>f4').tofile(root/'a.rsf@')
    (root/'a.rsf').write_text('in="a.rsf@" n1=8 n2=3 n3=2 d1=0.002 data_format=xdr_float')
    pq.write_table(pa.table({'samples':cube.reshape(-1,8).tolist(),'inline':[1,1,1,2,2,2]}),root/'a.parquet',row_group_size=2)
    for ext in ('zgy','rsf','parquet'):
        convert(root/('a.'+ext),root/ext)
        np.testing.assert_equal(np.load(root/ext/'samples.npy'),cube.reshape(-1,8) if ext=='parquet' else cube)
        assert len((root/ext/'traces.csv').read_text().splitlines())==7
    assert '2,100.0,202.0,' in (root/'zgy/traces.csv').read_text()
    pq.write_table(pa.table({'samples':[[1.],[1.,2.]]}),root/'bad.parquet')
    try:
        convert(root/'bad.parquet',root/'bad')
        raise AssertionError('Expected length rejection')
    except ValueError:
        assert not (root/'bad').exists()
    np.save(root/'ai.npy',np.array([[0,0],[1,np.nan],[2,-1]],'f'))
    convert(root/'ai.npy',root/'scores',True)
    m=json.loads((root/'scores/metadata.json').read_text())
    assert (m['outside_probability'],m['nonfinite'],m['dead'])==(2,1,1)
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=shutil.which('chromium'))
        t=b.new_page()
        t.set_default_timeout(15000)
        t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
        t.wait_for_function('D.demo')
        errors=[]
        t.on('pageerror',lambda e:errors.append(e.stack))
        def load(name,extra=None):
            print('Loading',name,flush=True)
            files=[str(root/name)]
            if extra: files.append(str(root/extra))
            t.set_input_files('#file',files)
            t.wait_for_function("name=>D.name===name||document.querySelector('#note').textContent.includes('Import stopped')",arg=name)
            assert t.evaluate("D.name")==name,t.inner_text('#note')
        load('a.zgy')
        assert t.evaluate("volume&&X.join()==='200,202,204'&&Y.join()==='100,101'&&D.values[47]===47")
        t.evaluate('comparePanel()')
        t.set_input_files('#refFile',str(root/'a.zgy'))
        t.check('#confirmAlignment')
        t.click('#loadReference')
        t.wait_for_function("reference?.name==='a.zgy'")
        assert t.evaluate("refValue(5,7)===47")
        t.evaluate('closeLab()')
        t.evaluate('mlPanel()')
        t.set_input_files('#layer',str(root/'a.zgy'))
        t.evaluate('applyLayer()')
        t.wait_for_function("overlayData?.[47]===47")
        with ZgyWriter(str(root/'depth.zgy'),size=cube.shape,zunitdim=UnitDimension.length,
                       zunitfactor=.3048,zstart=100,zinc=10,annotstart=(1,2),annotinc=(1,1)) as z:
            z.write((0,0,0),cube)
        load('depth.zgy')
        assert t.evaluate("D.dt===0&&verticalValue(1)===33.528&&verticalTitle()==='Depth (m)'")
        load('a.rsf','a.rsf@')
        assert t.evaluate("volume&&D.values[47]===47&&D.text.includes('xdr_float')")
        load('a.parquet')
        assert t.evaluate("!volume&&D.count===6&&D.values[47]===47")
        grid=pa.table({'samples':cube.reshape(-1,8).tolist(),'inline':[1,1,1,2,2,2],
                       'crossline':[40,41,42]*2,'dt_us':[2000]*6,'delay_ms':[50]*6})
        pq.write_table(grid,root/'grid.parquet',compression='zstd')
        load('grid.parquet')
        assert t.evaluate("volume&&D.dt===2&&originTime===50&&val(4,21)===41")
        t.set_input_files('#file',str(root/'bad.parquet'))
        t.wait_for_function("document.querySelector('#note').textContent.includes('Import stopped')")
        assert t.evaluate("D.name==='grid.parquet'")
        t.set_input_files('#file',str(root/'a.rsf'))
        t.set_input_files('#rsfSamples',str(root/'a.rsf@'))
        t.wait_for_function("D.name==='a.rsf'")
        inline=b'data_format=native_float n1=8 n2=6 unit1=ms d1=4 o1=10 in=stdin\n\x0c\x0c\x04'
        (root/'inline.rsf').write_bytes(inline+cube.tobytes())
        load('inline.rsf')
        assert t.evaluate("!volume&&D.dt===4&&originTime===10&&D.values[47]===47")
        for name,opts in [('compressed.zgy',dict(compressor=ZgyCompressFactory('ZFP',snr=40))),
                          ('short.zgy',dict(datatype=SampleDataType.int16,datarange=(-4,4)))]:
            array=np.sin(np.arange(67*66*69).reshape(67,66,69)/10).astype('f')
            array[:64,:64,:64]=.5
            path=str(root/name)
            with ZgyWriter(path,size=array.shape,annotstart=(120,240),annotinc=(2,4),
                           zstart=50,zinc=2,zunitdim=UnitDimension.time,zunitfactor=.001,**opts) as z:
                z.write((0,0,0),array)
            with ZgyReader(path) as z:
                z.read((0,0,0),array)
            load(name)
            assert t.evaluate("volume&&D.dt===2&&originTime===50&&val(66,20)===122")
            import base64
            raw=t.evaluate("""()=>{let a=new Uint8Array(D.values.buffer),s=''
              for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768))
              return btoa(s)}""")
            np.testing.assert_allclose(np.frombuffer(base64.b64decode(raw),dtype='<f4'),array.ravel(),atol=1e-6)
        with ZgyWriter(str(root/'large.zgy'),size=(600,600,4),annotstart=(100,200),annotinc=(1,2)) as z:
            z.write((0,0,0),np.ones((64,64,4),'f'))
        t.set_input_files('#file',str(root/'large.zgy'))
        t.fill('#heightY','4')
        t.fill('#widthX','5')
        t.fill('#startX','3')
        t.click('#readArea')
        t.wait_for_function("D.name==='large.zgy'")
        assert t.evaluate("D.region&&D.count===20&&X[0]===204&&D.values[79]===1")
        t.evaluate("qc();scanEntireFile()")
        t.wait_for_selector("#fullCsv")
        assert "360000 / 360000" in t.inner_text("#lab")
        t.evaluate("closeLab()")
        t.evaluate('navigator.serviceWorker.ready.then(()=>true)')
        t.wait_for_function('!!navigator.serviceWorker.controller')
        t.context.set_offline(True)
        load('compressed.zgy')
        load('a.parquet')
        t.context.set_offline(False)
        assert not errors,errors
        t.set_input_files('#file',str(root/'ai.npy'))
        t.wait_for_function("D.name==='ai.npy'")
        t.evaluate("attach({...D,name:'pred.npy'});qc()")
        t.click('#lab summary')
        t.fill('#clientName','Test <example>')
        with t.expect_download() as result:
            t.get_by_text('Download client report').click()
        f=root/'report.html'
        result.value.save_as(f)
        t=b.new_page()
        t.set_content(f.read_text())
        body=t.inner_text('body')
        assert 'Test <example>' in body and '2 distinct selected traces' in body
        assert 'pred.npy' in body and 'Outside [0, 1]' in body and 'Sample-weighted RMS' in body
        assert len(t.pdf(prefer_css_page_size=True))>10000
        b.close()
print('ZGY, RSF, Parquet, AI and client report passed')
