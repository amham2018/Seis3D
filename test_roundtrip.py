"""Validate subset exports independently with segyio and NumPy."""

from pathlib import Path
import tempfile, shutil, sys
import numpy as np
import segyio
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    base = Path(folder)
    b = p.chromium.launch(executable_path=shutil.which("chromium"))
    t = b.new_page()
    t.goto(sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8173/")
    t.wait_for_function("D.demo")

    def load(name):
        t.set_input_files("#file", base / name)
        if name.endswith(".sgy"):
            t.click("#skipSegy")
        t.wait_for_function("s=>D.name===s&&!D.preview", arg=name)
        t.evaluate("exportPanel()")

    def write(kind):
        with t.expect_download(timeout=5000) as result:
            t.evaluate("kind=>exportData(kind)", kind)
        return str(result.value.path())

    cube = np.random.default_rng(118).normal(size=(4, 5, 256)).astype("f")
    np.save(base / "control.npy", cube)
    load("control.npy")
    t.fill("#exportDt", "2000")
    t.fill("#begin", "4")
    np.testing.assert_array_equal(np.load(write("npy")), cube[:, :, 4:])
    for kind, fmt in [("sgy", 5), ("ibm", 1)]:
        with segyio.open(write(kind), "r") as f:
            assert f.bin[3225] == fmt and f.bin[3217] == 2000 and f.bin[3221] == 252
            assert f.tracecount == 20
            for j, h in enumerate(f.header):
                assert (h[189], h[193], h[109]) == (j // 5, j % 5, 8)
                np.testing.assert_allclose(
                    f.trace[j], cube[j // 5, j % 5, 4:], rtol=1e-6
                )
    print("Independent NPY, IEEE and IBM subset comparisons passed", flush=True)
    t.evaluate("closeLab()")
    segyio.tools.from_array3D(str(base / "scaled.sgy"), cube, format=5, dt=2000)
    with segyio.open(str(base / "scaled.sgy"), "r+") as f:
        f.bin[3501] = 1
        for h in f.header:
            h.update({109: 125, 111: 300, 113: 450, 215: -10})
    load("scaled.sgy")
    assert t.evaluate("D.rev===1&&originTime===12.5")
    t.fill("#begin", "4")
    with segyio.open(write("sgy"), "r") as f:
        for h in f.header:
            assert (h[109], h[111], h[113], h[215]) == (205, 300, 450, -10), (
                h[109],
                h[111],
                h[113],
                h[215],
            )
    print("Scaled delay and mute times preserved")
    b.close()
