"""Run python validate_zgy.py FOLDER [viewer_url] with the public fixtures listed in README."""

import numpy as np, segyio, sys, shutil, csv
from pathlib import Path
from openzgy.api import ZgyReader
from playwright.sync_api import sync_playwright

root = Path(sys.argv[1])
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=shutil.which("chromium"))
    t = b.new_page(viewport={"width": 1500, "height": 950})
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.goto(sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8173/")
    t.wait_for_function("D.demo&&shots?.length")
    ev = t.evaluate

    def load(f):
        t.set_input_files("#file", f)
        if f.suffix == ".segy":
            t.click("#skipSegy")
            t.click("#acceptFixed")
        t.wait_for_function("n=>D.name===n&&!D.preview", arg=f.name, timeout=10000)

    files = sorted(root.glob("small-*.zgy"))
    assert len(files) == 5
    for f in files:
        load(f)
        with ZgyReader(str(f)) as z:
            samples = np.empty(z.size, dtype="f")
            z.read((0, 0, 0), samples)
            xyz = [
                z.indexToWorld((i, j))
                for i in range(z.size[0])
                for j in range(z.size[1])
            ]
            actual = ev("pool.map(j=>[val(j,18),val(j,19)])")
            print(f.name, ev("D.n"), actual[0], xyz[0], flush=True)
            np.testing.assert_allclose(
                ev("Array.from(D.values)"), samples.ravel(), atol=1e-6, rtol=1e-6
            )
            np.testing.assert_allclose(actual, xyz, atol=1e-8, rtol=0)
        if "rotated" in f.name:
            ev("switchTab(3);surveyPanel()")
            ev("closeLab()")
            ev("exportPanel()")
            with t.expect_download() as x:
                ev("traceMap()")
            download = x.value.path()
            np.testing.assert_allclose(
                np.loadtxt(download, delimiter=",", skiprows=1, usecols=(7, 8)),
                xyz,
                atol=1e-8,
            )
            ev("closeLab()")
            assert ev(
                """()=>{let m=JSON.parse(D.text);m.controlPoints[3][2]+=100;return worldTransform({...D,text:JSON.stringify(m)})===null}"""
            )
    load(root / "viking_small.segy")
    ev("switchTab(1);setStyle(3);qc()")
    with t.expect_download() as x:
        ev("clientReport()")
    download = x.value.path()
    assert "Shot gathers" in Path(download).read_text()
    ev("shotReview()")
    assert ev(
        "document.getElementById('shotRows').scrollWidth<=document.getElementById('shotRows').clientWidth"
    )

    with t.expect_download() as x:
        t.click("#saveShots")
    download = x.value.path()
    rows = list(csv.reader(open(download)))[1:]
    assert len(rows) == 4
    with segyio.open(str(root / "viking_small.segy"), ignore_geometry=True) as f:
        for row in rows:
            sel = f.attributes(9)[:] == int(row[0])
            offs = f.attributes(37)[:][sel]
            assert list(map(int, row[1:9])) == [
                120,
                1,
                120,
                0,
                0,
                0,
                min(offs),
                max(offs),
            ]
            np.testing.assert_allclose(
                float(row[10]),
                np.sqrt(np.mean(f.trace.raw[:][sel].astype(float) ** 2)),
                rtol=1e-5,
            )
    t.click('[data-shot="1"]')
    assert ev("pool.length===120&&pool.every(j=>val(j,1)===4)")

    assert ev("tab===1&&sectionType===3")
    ev("""()=>{const j=pool[3];H.setInt32(j*240+12,val(pool[2],2),D.little)}""")
    assert ev("shotSummary()[0].values.slice(4,7)") == [1, 0, 1]
    ev("pool.reverse()")
    assert ev("shotSummary()[0].values.slice(4,7)") == [1, 0, 1]
    assert not errors, errors
    b.close()
