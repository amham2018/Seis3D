"""Check local conversion, row order, evidence and printed report."""
from pathlib import Path
import tempfile, json, shutil, sys
import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
from openzgy.api import ZgyWriter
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
        t.set_input_files('#file',str(root/'a.zgy'))
        t.wait_for_selector('a[download][href="deliverable.py"]')
        t.evaluate('closeLab()')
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
