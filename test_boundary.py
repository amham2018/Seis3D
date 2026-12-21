"""Check polygon coverage against Shapely 2.1+ over multiple scan windows."""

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

    t.click("#boundaryTools summary")
    t.fill(
        "#boundaryText",
        "boundary,100,900\nboundary,200,1200\nboundary,200,900\nboundary,100,1200",
    )
    t.click("#checkGate")
    assert "crosses" in t.inner_text("#warning")
    import shapely

    rings = {
        "boundary": [
            (20, 100),
            (20, 420),
            (90, 490),
            (460, 490),
            (560, 400),
            (560, 240),
            (475, 240),
            (475, 160),
            (560, 160),
            (560, 100),
            (420, 30),
            (120, 30),
        ],
        "exclude1": [(185, 115), (185, 220), (265, 220), (265, 115)],
        "exclude2": [(220, 180), (230, 245), (275, 210)],
        "exclude3": [(295, 310), (330, 410), (410, 390), (390, 310)],
    }
    csv_text = "ring,inline,crossline\n" + "".join(
        f"{name},{100 + y * 2},{900 + x * 3}\n"
        for name, points in rings.items()
        for y, x in points
    )
    Path(root / "boundary.csv").write_text(csv_text)
    t.set_input_files("#boundaryFile", root / "boundary.csv")
    t.wait_for_function(
        "document.getElementById('boundaryText').value.includes('exclude3') && !document.getElementById('boundaryText').disabled"
    )
    y, x = np.indices((600, 510))
    planned = shapely.intersects_xy(shapely.Polygon(rings["boundary"]), y, x)
    for ring in list(rings.values())[1:]:
        planned &= ~shapely.intersects_xy(shapely.Polygon(ring), y, x)
    keep = (y != 120) & (x != 300) & ~((y >= 340) & (y < 400) & (x >= 100) & (x < 140))
    gaps = planned & ~keep
    outside = (~planned & keep).sum() + 1
    print(
        "planned", planned.sum(), "missing", gaps.sum(), "outside", outside, flush=True
    )
    t.click("#checkGate")
    assert ev('extraEvidence["Planned bins"]') == int(planned.sum())
    t.locator("#gateResult").scroll_into_view_if_needed()
    t.click("#scanPlan")
    t.wait_for_selector("#gridCsv", timeout=120000)
    result = t.inner_text("#lab")
    print(result[:1100], flush=True)
    assert "302493 / 302493" in result and f"{gaps.sum():,} missing" in result
    assert (
        "Missing inlines (1) · 340" in result
        and "Missing crosslines (1) · 1800" in result
    )
    with t.expect_download() as f:
        t.click("#gridCsv")
    f.value.save_as(root / "grid.csv")
    observed = np.zeros_like(planned, dtype=int)
    nr = 0
    with open(root / "grid.csv") as stream:
        for row in csv.DictReader(stream):
            if row["Finding"] == "Missing range":
                i = (int(row["Inline"]) - 100) // 2
                a = (int(row["First crossline"]) - 900) // 3
                end = (int(row["Last crossline"]) - 900) // 3
                observed[i, a : end + 1] += 1
            if row["Finding"] == "Outside footprint":
                nr += 1
    assert nr == outside
    np.testing.assert_array_equal(gaps, observed)
    ev(
        """()=>{$('fullProject').value='Survey boundary verification';$('fullNotes').value='Synthetic SEG-Y with a concave perimeter and three exclusion polygons. Review deliveries outside the planned area separately from missing bins.'}"""
    )
    with t.expect_download() as f:
        ev("$('fullHtml').click()")
    f.value.save_as(root / "report.html")
    r = b.new_page(viewport={"width": 1050, "height": 1100})
    r.set_content(Path(root / "report.html").read_text())
    assert f"{gaps.sum():,} missing" in r.inner_text("body")
    assert not errors, errors
    b.close()
