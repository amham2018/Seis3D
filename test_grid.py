"""Validate full-file planned-grid counts and missing ranges across windows."""

import sys, csv
import shutil
import tempfile
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8173/"


def make_file(path, ny, nx, reverse=False, custom=False, conflict=False):
    header = bytearray(b"C01 EPSG:32631".ljust(3200) + bytes(400))
    for p, value in [
        (3216, 2000),
        (3220, 8),
        (3224, 5),
        (3228, 4),
        (3500, 256),
        (3502, 1),
    ]:
        header[p : p + 2] = value.to_bytes(2, "big")
    records = np.zeros((ny * nx, 272), np.uint8)
    positions = np.arange(ny * nx)
    y, x = divmod(positions, nx)
    keep = (y != 120) & (x != 300) & ~((y >= 340) & (y < 400) & (x >= 100) & (x < 140))
    positions = np.r_[positions[keep], 0, ny * nx]
    records = records[: len(positions)]
    if reverse:
        positions = positions[::-1]

    def word(p, values, kind=">i4"):
        values = np.broadcast_to(values, (len(positions),)).astype(kind)
        records[:, p : p + values.itemsize] = values.view(np.uint8).reshape(
            len(positions), -1
        )

    word(8 if custom else 188, 2 * (positions // nx) + 100)
    word(20 if custom else 192, 3 * (positions % nx) + 900)
    word(114, 462 if conflict else 8, ">u2")
    word(116, 2000, ">u2")
    word(180, 500000 + positions % nx)
    word(184, 6000000 + positions // nx)
    word(88, 1, ">i2")
    for i in range(8):
        word(
            240 + i * 4,
            np.sin(i * np.pi / 4) * (1 + 0.1 * np.sin(positions / 5000)),
            ">f4",
        )
    with path.open("wb") as out:
        out.write(header)
        records.tofile(out)


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    root = Path(tmp)
    b = p.chromium.launch(executable_path=shutil.which("chromium"))
    t = b.new_page(viewport={"width": 1500, "height": 1050})
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.goto(URL)
    ev = t.evaluate
    t.wait_for_function("D.demo")

    def load(name):
        t.set_input_files("#file", root / name)
        if name.endswith(".sgy"):
            t.click("#skipSegy")
        t.wait_for_function("name=>D.name===name&&!D.preview", arg=name)

    make_file(root / "Planned-grid.sgy", 600, 510)
    load("Planned-grid.sgy")
    ev("qc();reviewGate()")
    t.fill("#planY", "100,1298,2")
    t.fill("#planX", "900,2427,0")
    t.click("#scanPlan")
    assert "positive step" in t.inner_text("#warning")
    t.fill("#planX", "900,2427,3")
    t.click("#checkGate")
    assert ev('extraEvidence["Missing planned bins"]') == 6000
    t.locator("#gateResult").scroll_into_view_if_needed()
    t.click("#scanPlan")
    t.wait_for_selector("#gridCsv", timeout=120000)
    result = t.inner_text("#lab")
    print(result[:1000], flush=True)
    assert "302493 / 302493" in result and "3,509 missing" in result
    assert (
        "Missing inlines (1) · 340" in result
        and "Missing crosslines (1) · 1800" in result
    )
    assert "1 repeated" in result and "1 off-grid" in result
    with t.expect_download() as f:
        t.click("#gridCsv")
    f.value.save_as(root / "grid.csv")
    rows = list(csv.DictReader(open(root / "grid.csv")))
    gaps = [r for r in rows if r["Finding"] == "Missing range"]
    assert sum(int(r["Count"]) for r in gaps) == 3509
    assert any(r["Inline"] == "340" and r["Count"] == "510" for r in gaps)
    assert any(
        r["Inline"] == "780"
        and r["First crossline"] == "1200"
        and r["Last crossline"] == "1317"
        for r in gaps
    )
    assert any(
        r["Finding"] == "Off-grid trace" and r["Source trace ID"] == "302493"
        for r in rows
    )
    assert any(
        r["Finding"] == "Repeated bin"
        and r["Inline"] == "100"
        and r["First crossline"] == "900"
        for r in rows
    )
    ev(
        """()=>{$('fullProject').value='Planned grid verification';$('fullNotes').value='Synthetic 600 × 510 survey. One absent inline, one absent crossline, a 60 × 40 central gap, one repeated bin and one off-grid trace. All detected.'}"""
    )
    with t.expect_download() as f:
        ev("$('fullHtml').click()")
    f.value.save_as(root / "report.html")
    r = b.new_page(viewport={"width": 1050, "height": 1100})
    r.set_content(Path(root / "report.html").read_text())
    assert "3,509 missing" in r.inner_text("body")
    assert not errors, errors
    b.close()
