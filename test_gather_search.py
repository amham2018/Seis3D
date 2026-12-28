"""Exercise whole-file gather search and export across the browser trace budget."""
import csv
import shutil
import sys
import tempfile
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright


def fixture(path):
    su = path.suffix == '.su'
    endian = '<' if su else '>'
    dtype = np.dtype({'names':['shot','channel','line','cdp','offset','ns','dt','samples'],
                      'formats':[endian+x for x in ('i4','i4','i4','i4','i4','u2','u2','8f4')],
                      'offsets':[8,12,16,20,36,114,116,240], 'itemsize':272})
    traces = np.zeros(300009, dtype=dtype)
    traces['ns'], traces['dt'] = 8, 2000
    traces['shot'] = 1
    traces['shot'][[2,299999,300000,300008]] = 77
    traces['channel'][[2,299999,300000,300008]] = [3,1,2,2]
    traces['cdp'][[299998,300000,300004]] = 44
    traces['offset'][[299998,300000,300004]] = [100,0,-100]
    # Byte 17 serves as a custom line identifier here, including unset zeros.
    traces['line'][[2,299998,299999,300000,300004,300008]] = [0,-7,-7,0,-7,-7]
    traces['dt'][300004] = 4000
    traces['samples'][:,0] = np.arange(1,len(traces)+1)
    with path.open('wb') as f:
        if not su:
            header = bytearray(b'C01 GATHER TEST'.ljust(3200)+bytes(400))
            for pos,v in [(3216,2000),(3220,8),(3224,5),(3228,5),(3500,256),(3502,1)]:
                header[pos:pos+2] = v.to_bytes(2,'big')
            f.write(header)
        traces.tofile(f)
    def ids(key,order,value,line=None):
        mask = traces[key]==value
        if line is not None:
            mask &= traces['line']==line
        match = np.flatnonzero(mask)
        return (match[np.argsort(traces[order][match],kind='stable')]+1).tolist()
    return (ids('shot','channel',77),ids('cdp','offset',44),
            ids('shot','channel',77,0),ids('cdp','offset',44,-7))


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror',lambda e:errors.append(e.stack))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    ev = page.evaluate
    page.wait_for_function('D.demo')

    def select_line(line):
        page.fill('#lineWord','17')
        page.fill('#lineValue',str(line))

    def search(key,number):
        page.select_option('#gatherKey',key)
        page.fill('#gatherId',str(number))
        page.click('#searchGather')

    for suffix in ('sgy','su'):
        path = Path(tmp)/('split.'+suffix)
        shot,cdp,zero,negative = fixture(path)
        page.set_input_files('#file',str(path))
        if suffix=='sgy':
            page.click('#skipSegy')
        page.wait_for_function('name=>D.name===name&&!D.preview&&isWindow()',arg=path.name)
        assert ev('D.count===300000')
        offset = 300000 if suffix=='su' else 0
        if offset:
            ev('jump(1)')
            page.wait_for_function('D.offset===300000&&!D.preview')
        ev('surveyPanel()')
        assert 'may omit' in page.inner_text('#importReview')
        if suffix=='sgy':
            ev("$('gatherId').value=77;$('searchGather').click();$('cancelGather').click()")
            assert ev('isWindow() && D.count===300000 && lab.open')
            for number,reason in [(99,'No matching'),(1,'exceeds')]:
                search('0',number)
                page.wait_for_function("msg=>$('gatherProgress')?.textContent.includes(msg)",arg=reason)
                assert ev('isWindow() && !D.region')
                page.click('#cancelGather')
        search('0',77)
        page.wait_for_function('D.count===4 && !!D.region')
        assert ev('pool.map(sourceId)')==shot
        assert ev('pool.map(j=>amp(j,0))')==shot
        assert ev('D.sourceTotal===300009 && tab===1 && sectionType===3')
        ev('surveyPanel()')
        page.select_option('#gatherKey','0')
        page.fill('#gatherId','77')
        page.fill('#lineWord','17')
        page.click('#inspectGather')
        assert 'line ID' in page.inner_text('#warning') and ev('pool.map(sourceId)')==shot
        select_line(0)
        for byte in ('','9','12','238'):
            page.fill('#lineWord',byte)
            page.click('#searchGather')
            assert 'line byte' in page.inner_text('#warning') and ev('D.count===4')
        select_line(0)
        page.click('#inspectGather')
        assert ev('pool.map(sourceId)')==zero
        label = 'Shot byte 9 = 77 / Line byte 17 = 0'
        assert label in page.inner_text('#summary')
        ev('qc()')
        with page.expect_download() as dl:
            ev('report()')
        with dl.value.path().open() as f:
            assert label in next(csv.DictReader(f))['Header checks']
        ev('exportPanel()')
        with page.expect_download() as dl:
            ev("exportData('sgy')")
        out = dl.value.path().read_bytes()
        assert len(out)==3600+272*len(zero) and label.encode() in out[:3200]
        ev('chooseAll()')
        assert not ev('gatherSelection')
        ev('surveyPanel()')
        select_line(0)
        search('0',77)
        page.wait_for_function('D.count===2 && D.region.includes("Line byte 17 = 0")')
        assert ev('pool.map(sourceId)')==zero
        ev('surveyPanel()')
        search('1',44)
        page.wait_for_function('D.count===3 && !!D.region')
        assert ev('pool.map(sourceId)')==cdp
        assert ev('pool.map(j=>amp(j,0))')==cdp
        assert ev('timingIssue') and 'timing' in page.inner_text('#status')
        ev('surveyPanel()')
        page.select_option('#gatherKey','1')
        page.fill('#gatherId','44')
        select_line(-7)
        page.click('#inspectGather')
        assert ev('pool.map(sourceId)')==negative
        ev('surveyPanel()')
        select_line(-7)
        search('1',44)
        page.wait_for_function('D.count===2 && D.region.includes("Line byte 17 = -7")')
        assert ev('pool.map(sourceId)')==negative
        assert ev('pool.map(j=>amp(j,0))')==negative
        ev('exportPanel()')
        with page.expect_download() as dl:
            ev('traceMap()')
        with dl.value.path().open() as f:
            rows = list(csv.DictReader(f))
            assert [int(r['Source trace']) for r in rows]==negative
            assert all(r['Selection filter']=='CDP byte 21 = 44 / Line byte 17 = -7' for r in rows)
        ev('closeLab()')
        page.click('#returnWindow')
        page.wait_for_function('offset=>isWindow() && D.offset===offset && !D.preview', arg=offset)
        print(suffix,shot,cdp,'passed',flush=True)
    assert not errors, errors
    browser.close()
