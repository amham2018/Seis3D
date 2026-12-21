"""Optional full-file benchmark. Requires 2.18 GB free temporary space."""

import numpy as np, time, sys, shutil, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    f = Path(folder) / "Reference-256x512.sgy"
    n = 4096
    h = bytearray(b"C01 SYNTHETIC REFERENCE".ljust(3200) + bytes(400))
    for pos, v in [(3216, 2000), (3220, n), (3224, 5), (3500, 256), (3502, 1)]:
        h[pos : pos + 2] = v.to_bytes(2, "big")
    a = np.zeros((512, 240 + n * 4), "u1")

    def word(pos, v, fmt=">i4"):
        b = np.broadcast_to(v, (512,)).astype(fmt)
        a[:, pos : pos + b.itemsize] = b.view("u1").reshape(512, -1)

    word(114, n, ">u2")
    word(116, 2000, ">u2")
    word(88, 1, ">i2")
    word(192, np.arange(512) + 2000)
    word(72, 500000)
    word(80, 500000)
    a[:, 240:] = np.sin(np.arange(n) * 0.17).astype(">f4").view("u1")
    with f.open("wb") as out:
        out.write(h)
        for y in range(256):
            word(188, 1000 + y)
            if y == 255:
                a[-1, 240:] = 0
                a[-2, 240:244] = np.array([100], ">f4").view("u1")
            a.tofile(out)
    print(f.stat().st_size, flush=True)
    b = p.chromium.launch(executable_path=shutil.which("chromium"))
    t = b.new_page(viewport={"width": 1440, "height": 940})
    t.on("pageerror", lambda e: print(e, flush=True))
    t.goto(sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8173/")
    t.wait_for_function("D.demo")
    t.set_input_files("#file", f)
    t.click("#skipSegy")
    t.wait_for_function("D.total===131072&&!D.preview")
    start = time.monotonic()
    t.evaluate("qc();scanEntireFile()")
    t.wait_for_selector("#fullCsv", timeout=300000)
    print("seconds", time.monotonic() - start, t.inner_text("#lab"), flush=True)
    assert "131072" in t.locator("#lab tr").filter(has_text="Dead traces").inner_text()
    assert "131071" in t.locator("#lab tr").filter(has_text="Peak >").inner_text()
    assert "Possible shift" not in t.inner_text("#lab")
    t.get_by_text("Client report details").click()
    t.fill("#fullProject", "Synthetic verification · Grid 256 × 512")
    t.fill("#fullReviewer", "Automated regression test")
    t.fill(
        "#fullNotes",
        "Known synthetic defects on traces 131071 and 131072. Both identified. This example does not establish field-survey acceptance.",
    )
    with t.expect_download() as x:
        t.click("#fullHtml")
    r = b.new_page(viewport={"width": 1024, "height": 1024})
    r.set_content(x.value.path().read_text())
    assert "Synthetic verification" in r.inner_text("body")
    with t.expect_download() as x:
        t.click("#fullCsv")
    assert "131071" in x.value.path().read_text()
    b.close()
