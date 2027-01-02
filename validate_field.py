"""Usage: python validate_field.py folder_with_three_public_files [viewer_url [fixture_name]]"""

import shutil
import struct
from test_band_power import check_band
from test_record_review import verify_copy
from test_header_copy import verify_edit, apply_word
import segyio, numpy as np, sys, base64
from pathlib import Path
from playwright.sync_api import sync_playwright


def check_recovery(page, paths):
    """Round-trip a local checkpoint file, then compare the entire copied SEG-Y."""
    def load(path):
        page.evaluate('window.beforeRecovery=D;true')
        page.set_input_files('#file', path)
        page.click('#skipSegy')
        if path.name.startswith('viking'):
            page.click('#acceptFixed')
        page.wait_for_function('name=>D!==window.beforeRecovery&&D.name===name&&!D.preview', arg=path.name)

    for i, path in enumerate(paths):
        load(path)
        page.evaluate('usePool([2,3,4,5,6,7,8,9]);editPanel()')
        apply_word(page, 121, 36)
        page.click('#wordRecovery')
        page.click('#recAdd')
        page.wait_for_function('n=>recEntries.rows.length===n&&!recSave.disabled', arg=i+1)
        if i==len(paths)-1:
            with page.expect_download() as dl:
                page.click('#recSave')
            bundle = dl.value.path().read_bytes()
        page.keyboard.press('Escape')

    page.reload()
    page.wait_for_function('D.demo')
    assert page.evaluate('!recoveryEntries.length')
    for i, path in enumerate(reversed(paths)):
        load(path)
        page.click('#projectList')
        page.click('#openRecovery')
        page.wait_for_function('!recAdd.disabled')
        if not i:
            page.set_input_files('#recFile', dict(name='recovery.json', mimeType='application/json', buffer=bundle))
        page.wait_for_function('!recAgree.disabled')
        page.check('#recAgree')
        page.click('#recRestore')
        with page.expect_download() as dl:
            page.click('#wordSave')
        out = dl.value.path()
        expected = bytearray(path.read_bytes())
        with segyio.open(str(path), ignore_geometry=True) as source, segyio.open(str(out), ignore_geometry=True) as copy:
            stride = 240 + source.bin[3221] * {1:4, 3:2}[source.bin[3225]]
            for j in range(2, 10):
                struct.pack_into('>h', expected, 3600+j*stride+120, 36)
            assert out.read_bytes()==expected
            np.testing.assert_array_equal(copy.trace.raw[:], source.trace.raw[:])
            np.testing.assert_equal(copy.attributes(121)[2:10], 36)
            print('Recovered original-format copy', path.name, source.tracecount, 'traces', flush=True)
        page.click('#wordUndo')
        assert page.evaluate('headerJournals.get(D).size===0')


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=shutil.which("chromium"))
    t = b.new_page(viewport={"width": 1550, "height": 1000})
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.goto(sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8173/")
    t.wait_for_function("D.demo")
    ev = t.evaluate
    names = ["f3.sgy", "viking_small.segy", "F3_seismic.npy"]
    if len(sys.argv)>3:
        if sys.argv[3] not in names:
            raise ValueError("Unknown field fixture")
        names = [sys.argv[3]]
    for name in names:
        path = Path(sys.argv[1]) / name
        t.set_input_files("#file", path)
        if not name.endswith("npy"):
            t.click("#skipSegy")
        if name.startswith("viking"):
            t.wait_for_selector("#acceptFixed")
            assert "1500" in t.inner_text("#lab")
            t.click("#acceptFixed")
        t.wait_for_function("name=>D.name===name&&!D.preview", arg=name, timeout=8000)
        print(
            name, ev("[D.count,D.n,D.dt,volume,shots.length,sectionType]"), flush=True
        )
        if name.endswith("npy"):
            a = np.load(path)
        else:
            with segyio.open(str(path), ignore_geometry=True) as f:
                assert ev("[D.dt,D.n,D.count]") == [
                    f.bin[3217] / 1000,
                    f.bin[3221],
                    f.tracecount,
                ]
                a = f.trace.raw[:]
                for i, key in [
                    (1, 9),
                    (2, 13),
                    (3, 21),
                    (5, 37),
                    (15, 109),
                    (16, 115),
                    (17, 117),
                    (20, 189),
                    (21, 193),
                ]:
                    np.testing.assert_equal(
                        ev("i=>pool.map(j=>val(j,i))", i), f.attributes(key)[:]
                    )
                for i, key in [
                    (11, 73),
                    (12, 77),
                    (13, 81),
                    (14, 85),
                    (18, 181),
                    (19, 185),
                ]:
                    s = f.attributes(71)[:].astype(float)
                    factors = np.where(s == 0, 1, s)
                    factors[s < 0] = -1 / s[s < 0]
                    np.testing.assert_allclose(
                        ev("i=>pool.map(j=>val(j,i))", i),
                        f.attributes(key)[:] * factors,
                    )
        buf = ev(
            """()=>{let x=new Uint8Array(D.values.buffer),s='';for(let i=0;i<x.length;i+=16384)s+=String.fromCharCode(...x.subarray(i,i+16384));return btoa(s)}"""
        )
        np.testing.assert_array_equal(
            np.frombuffer(base64.b64decode(buf), "<f4"), a.ravel()
        )
        ev("switchTab(1);setStyle(3)")
        ev("qc()")
        print(
            ev("Object.fromEntries(Object.entries(issues).map(([k,v])=>[k,v.length]))"),
            flush=True,
        )
        np.testing.assert_allclose(
            ev("pool.map(j=>stats[j*4])"),
            np.sqrt(np.mean(a.reshape(-1, a.shape[-1]).astype(float) ** 2, axis=1)),
            rtol=1e-10,
        )
        print(f"Verified {a.size} amplitudes and {len(a.reshape(-1, a.shape[-1]))} trace RMS values")
        if name == "f3.sgy":
            assert ev(
                "issues['Fixed trace length conflict'].length===414&&!issues['Zero receiver XY']"
            )
            t.select_option("#headerMode", "Acquisition")
            assert ev("issues['Zero receiver XY'].length===414")
            t.select_option("#headerMode", "Stacked")
        if name.startswith("viking"):
            assert ev(
                "issues['Fixed trace length conflict'].length===480&&issues['Coordinates outside declared angular range'].length===480"
            )
            ev(
                "document.getElementById('projectName').value='Viking · public tutorial extract';document.getElementById('reviewNotes').value='The binary header specifies 600 samples. All trace headers declare 1500. Data were read using the fixed 600-sample layout and checked against segyio. Verify coordinate units before spatial use. Apparent time shifts may reflect normal moveout.'"
            )
            with t.expect_download() as result:
                ev("clientReport()")
            r = b.new_page(viewport={"width": 1000, "height": 1030})
            r.set_content(result.value.path().read_text())
            assert (
                "Fixed record override 600" in r.inner_text("body")
                and r.locator("svg").count()
            )
            r.close()
        ev("closeLab()")
        if name.endswith("npy"):
            check_band(t,a,1,"cycles/sample",.04,.16)
        else:
            check_band(t,a,1000/ev("D.dt"),"Hz",10,40)
        t.click("#sdClose")
        if not name.endswith("npy"):
            counts = (414, 0, 0) if name == "f3.sgy" else (480, 0, 480)
            copy = verify_copy(t, path.read_bytes(), ">", counts)
            with segyio.open(str(copy), ignore_geometry=True) as fixed:
                np.testing.assert_array_equal(fixed.trace.raw[:], a)
                np.testing.assert_equal(fixed.attributes(115)[:], a.shape[1])
            # Separately check the normal regenerated rev 1 IEEE export.
            ev("exportPanel()")
            with t.expect_download(timeout=5000) as out:
                ev("exportData('sgy')")
            with segyio.open(str(out.value.path()), ignore_geometry=True) as ieee, \
                    segyio.open(str(path), ignore_geometry=True) as original:
                assert ieee.bin[3225] == 5 and ieee.bin[3221] == a.shape[1]
                np.testing.assert_array_equal(ieee.trace.raw[:], a)
                for word in [9, 13, 21, 37, 71, 73, 77, 81, 85, 89, 181, 185, 189, 193]:
                    np.testing.assert_array_equal(ieee.attributes(word)[:], original.attributes(word)[:])
            ev("closeLab()")
            print("IEEE samples and 14 header fields matched", flush=True)
            edited = verify_edit(t, path.read_bytes(), ">")
            with segyio.open(str(edited), ignore_geometry=True) as changed, \
                    segyio.open(str(path), ignore_geometry=True) as original:
                np.testing.assert_array_equal(changed.trace.raw[:], a)
                for word, selection, value in [(121, slice(2,10), 36), (123, slice(2), 17)]:
                    wanted = original.attributes(word)[:].copy()
                    wanted[selection] = value
                    np.testing.assert_array_equal(changed.attributes(word)[:], wanted)
        if name == "f3.sgy":
            ev("switchTab(3)")
            t.select_option("#columnGroup", index=1)
    originals = [Path(sys.argv[1])/name for name in names if name.endswith(('.sgy','.segy'))]
    if originals:
        check_recovery(t, originals)
    assert not errors, errors
    b.close()
