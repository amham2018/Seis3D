"""Exercise ZGY storage coverage and cache round trip with 328,833 traces.
Requires OpenZGY, NumPy, Playwright, Chromium and 500 MB of free temporary space.
"""

import csv, sys, tempfile, shutil
from playwright.sync_api import sync_playwright
from pathlib import Path
from openzgy.api import ZgyWriter, UnitDimension
import numpy as np

with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    with ZgyWriter(
        str(root / "Coverage.zgy"),
        size=(513, 641, 129),
        annotstart=(1000, 2000),
        annotinc=(1, 2),
        zunitdim=UnitDimension.time,
        zunitfactor=0.001,
        zinc=4,
    ) as z:
        for i in range(9):
            for j in range(11):
                if (i, j) in [(1, 2), (8, 10)]:
                    continue
                n = 64 if (i, j) == (3, 4) else 129
                a = np.tile(
                    np.sin(np.arange(n) * 0.3),
                    (min(64, 513 - i * 64), min(64, 641 - j * 64), 1),
                ).astype("f")
                if (i, j) in [(3, 4), (2, 3)]:
                    a.fill(0)
                if (i, j) == (4, 5):
                    a[0, 0, 0] = np.nan
                z.write((64 * i, 64 * j, 0), a)

    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=shutil.which("chromium"))
        t = b.new_page(viewport={"width": 1500, "height": 1050})
        t.on("pageerror", lambda e: print(e, flush=True))
        t.goto(sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8173/")
        t.wait_for_function("D.demo&&shots?.length")
        ev = t.evaluate
        t.set_input_files("#file", root / "Coverage.zgy")
        t.fill("#heightY", "320")
        t.fill("#widthX", "448")
        t.click("#readArea")
        t.wait_for_function('D.format==="ZGY"')
        ev("qc()")
        print(
            ev("Object.fromEntries(Object.entries(issues).map(([k,v])=>[k,v.length]))"),
            flush=True,
        )
        print(ev("[D.missingBricks,D.values[0]]"), flush=True)
        assert ev(
            "issues['Dead traces'].length===4096&&issues['ZGY · no stored samples'].length===4096&&issues['ZGY · partly stored trace'].length===4096&&issues['ZGY · stored non-finite samples'].length===1"
        )

        def save(js, name):
            with t.expect_download() as item:
                ev(js)
            item.value.save_as(root / name)

        save("clientReport()", "regional.html")
        assert "794624 unstored samples" in (root / "regional.html").read_text()
        save("report()", "selected.csv")

        with open(root / "selected.csv") as data:
            assert next(csv.DictReader(data))["Total in dataset"] == "328833"
        ev("scanEntireFile()")
        t.wait_for_selector("#fullCsv", timeout=180000)
        print(t.inner_text("#lab"), flush=True)
        for label, count in [
            ("Dead traces", "4,096"),
            ("ZGY · no stored samples", "4,097"),
            ("ZGY · partly stored trace", "4,096"),
            ("ZGY · stored non-finite samples", "1"),
        ]:
            assert (
                t.locator("#lab tr")
                .filter(has_text=label)
                .locator("td")
                .nth(1)
                .inner_text()
                == count
            )
        assert "794753 unstored samples" in t.inner_text("#lab")
        ev(
            "document.getElementById('fullProject').value='ZGY coverage verification';document.getElementById('fullNotes').value='Synthetic survey. Includes a missing edge bin, a partial depth interval, stored zero traces and one stored NaN. Confirm missing coverage against the survey plan.'"
        )
        save("$('fullHtml').click()", "report.html")
        save("$('fullCsv').click()", "findings.csv")
        assert "794753 unstored samples" in (root / "report.html").read_text()

        rows = list(csv.reader(open(root / "findings.csv")))
        assert any(
            row[3] == "ZGY · no stored samples" and row[4] == "328833" for row in rows
        )
        r = b.new_page(viewport={"width": 1080, "height": 1050})
        r.set_content((root / "report.html").read_text())
        ev("closeLab()")
        save("portable()", "region.s3dc")
        ev("demo()")
        t.set_input_files("#file", root / "region.s3dc")
        t.wait_for_function('D.format==="ZGY"')
        ev("qc()")
        assert "794624 unstored samples" in t.inner_text("#lab")
        b.close()
