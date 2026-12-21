"""Check the full-file scan across the 300,000-trace boundary."""
import sys
import shutil
import tempfile
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/'

def make_file(path, ny, nx, reverse=False, custom=False, conflict=False):
    header=bytearray(b'C01 EPSG:32631'.ljust(3200)+bytes(400))
    for p,value in [(3216,2000),(3220,8),(3224,5),(3228,4),(3500,256),(3502,1)]:
        header[p:p+2]=value.to_bytes(2,'big')
    records=np.zeros((ny*nx,272),np.uint8)
    positions=np.arange(ny*nx)
    if reverse:
        positions=positions[::-1]
    def word(p,values,kind='>i4'):
        values=np.broadcast_to(values,(ny*nx,)).astype(kind)
        records[:,p:p+values.itemsize]=values.view(np.uint8).reshape(len(positions),-1)
    word(8 if custom else 188,positions//nx+100)
    word(20 if custom else 192,positions%nx+900)
    word(114,462 if conflict else 8,'>u2')
    word(116,2000,'>u2')
    for i in range(8):
        word(240+i*4,positions+i,'>f4')
    with path.open('wb') as out:
        out.write(header)
        records.tofile(out)

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
    root=Path(tmp)
    b=p.chromium.launch(executable_path=shutil.which('chromium'))
    t=b.new_page(viewport={'width':1280,'height':860})
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.goto(URL)
    ev=t.evaluate
    t.wait_for_function('D.demo')
    def load(name):
        t.set_input_files('#file',root/name)
        if name.endswith(".sgy"): t.click("#skipSegy")
        t.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
    make_file(root/'boundary.sgy',600,501)
    with (root/'boundary.sgy').open('r+b') as f:
        f.seek(3600+188)
        first=f.read(8)
        f.seek(3600+300599*272+188)
        f.write(first)
        f.seek(-32,2)
        f.write(bytes(32))
    load('boundary.sgy')
    ev('qc();scanEntireFile()')
    t.click('#cancelScan')
    assert 'Incomplete' in t.inner_text('#coverage')
    ev('qc();scanEntireFile()')
    t.wait_for_selector('#fullCsv',timeout=90000)
    assert '300600 / 300600' in t.inner_text('#coverage')
    assert '1, 300600' in t.inner_text('#lab')
    assert '300600' in t.locator('#lab tr').filter(has_text='Dead traces').inner_text()
    assert not errors, errors
    print('Cancellation, cross-window repeated bins and dead last trace passed')
    b.close()
