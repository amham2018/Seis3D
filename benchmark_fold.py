"""Local Chromium dense grid benchmark. Run with the acceptance dependencies."""
import http.server
from pathlib import Path
import shutil
import tempfile
import threading
import time

import numpy as np
import psutil
from playwright.sync_api import sync_playwright

from acceptance import Quiet


def rss():
    total = 0
    parent = psutil.Process()
    for proc in [parent, *parent.children(recursive=True)]:
        try:
            total += proc.memory_info().rss
        except psutil.NoSuchProcess:
            pass
    return round(total / 2**20, 1)


def survey(path):
    # First nine X positions recur in the final window.
    data = np.zeros((300009, 64), dtype='<i4')
    data[:, 18] = 100 + np.arange(len(data)) % 300000
    data[:, 20] = data[:, 18] + 10
    words = data.view('<i2')
    words[:, 44], words[:, 57], words[:, 58] = 1, 4, 2000
    data.view('<f4')[:, 60] = np.arange(len(data)) + 1
    data.tofile(path)


def measure(page, step):
    ev = page.evaluate
    ev("s=>{$('cell').value=s}", step)
    before = ev('[D.offset,pool.map(sourceId),gatherSelection]')
    ev("$('scanFold').click()")
    page.wait_for_function("$('foldBar')?.value>0")
    cancel = ev("""() => {
        const start=performance.now()
        $('cancelFold').click()
        return new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now()-start)))
    }""")
    assert 'cancelled' in page.inner_text('#mapResult')
    assert ev('[D.offset,pool.map(sourceId),gatherSelection]') == before
    samples = [rss()]
    done = threading.Event()

    def sample():
        while not done.wait(.05):
            samples.append(rss())

    thread = threading.Thread(target=sample)
    thread.start()
    start = time.perf_counter()
    try:
        ev("$('scanFold').click()")
        page.wait_for_selector('#foldCSV', timeout=90000)
    finally:
        done.set()
        thread.join()
    seconds = time.perf_counter() - start
    count = 300000 // step
    assert page.inner_text('#mapResult').startswith(f'{count} occupied bins')
    assert ev('[D.offset,pool.map(sourceId),gatherSelection]') == before
    ev("$('foldNext').click()")
    assert f'Fold {step+min(step,9)} ·' in page.inner_text('#foldReadout')
    assert ev("$('foldX').value") == '0'
    ev("$('foldPrev').click()")
    assert ev("$('foldX').value") == str(count-1)
    assert f'First / last source ID {300001-step} / 300000' in page.inner_text('#foldReadout')
    ev("$('foldX').value=0;$('foldY').value=0;$('foldFind').click()")
    assert f'First / last source ID 1 / {300000+min(step,9)}' in page.inner_text('#foldReadout')
    page.wait_for_timeout(500)
    print(dict(cells=count, seconds=round(seconds,3), cancel_frame_ms=round(cancel,2),
               baseline_mib=samples[0], peak_mib=max(samples), retained_mib=rss()), flush=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p, \
            http.server.ThreadingHTTPServer(('127.0.0.1', 0), Quiet) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        path = Path(tmp)/'dense.su'
        survey(path)
        browser = p.chromium.launch(executable_path=shutil.which('chromium'))
        print(browser.version, flush=True)
        page = browser.new_page()
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.wait_for_function('D.demo')
        page.set_input_files('#file', path)
        page.wait_for_function('isWindow()')
        page.evaluate("""usePool([1,0],'prior selection');switchTab(4);mapTools()
            $('points').value=0;$('originX').value=100;$('originY').value=0""")
        for step in (30, 3, 1):
            measure(page, step)
        page.click('#foldInspect')
        page.wait_for_function('D.foldExtract&&D.count===2')
        assert page.evaluate('pool.map(sourceId)') == [1, 300001]
        assert page.evaluate('pool.map(j=>amp(j,0))') == [1, 300001]
        browser.close()
        server.shutdown()
