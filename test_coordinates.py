import sys, shutil, segyio, numpy as np
from pyproj import Transformer
from playwright.sync_api import sync_playwright
import tempfile, os

with tempfile.TemporaryDirectory() as folder:
    os.chdir(folder)
    path = "Rotated-test.sgy"
    cube = np.random.default_rng(0).normal(0, 0.02, (80, 100, 200)).astype("f4")
    v = (np.arange(200) - 85 - 12 * np.sin(np.arange(100)[:, None] / 15)) / 4
    cube += (1 - 2 * v * v) * np.exp(-v * v)
    segyio.tools.from_array3D(path, cube, format=5, dt=2000)
    with segyio.open(path, "r+") as f:
        f.bin[3501] = 1
        f.bin[3255] = 1
        for j, h in enumerate(f.header):
            i, k = divmod(j, 100)
            h.update(
                {
                    189: 100 + i,
                    193: 500 + k,
                    71: -10,
                    89: 1,
                    181: (200000 + 20 * i - 15 * k) * 10,
                    185: (6000000 + 15 * i + 20 * k) * 10,
                }
            )
    with open(path, "r+b") as f:
        f.write("C01 WGS84 UTM ZONE 31N EPSG:32631".ljust(3200).encode("cp037"))
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=shutil.which("chromium"))
        t = b.new_page(viewport={"width": 1500, "height": 1050})
        t.on("pageerror", lambda e: print(str(e)[:200]))
        t.goto(sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8173/")
        t.wait_for_function("D.demo")
        t.set_input_files("#file", path)
        t.click("#skipSegy")
        t.wait_for_function("D.name==='Rotated-test.sgy'&&!D.preview")
        ev = t.evaluate
        ev("switchTab(1);setStyle(3);surveyLocation()")
        print(
            ev(
                "[D.text.slice(0,60),$('earthSummary').textContent,$('earthStatus').textContent]"
            )
        )
        assert "8,000 mapped" in t.inner_text("#earthSummary")
        lon, lat = Transformer.from_crs(32631, 4326, always_xy=True).transform(
            200047.5, 6001582.5
        )
        assert (
            abs(
                float(t.inner_text("#earthSummary").split("centre ")[1].split("°")[0])
                - lat
            )
            < 0.00001
        )
        assert (
            abs(
                float(
                    t.inner_text("#earthSummary").split("latitude, ")[1].split("°")[0]
                )
                - lon
            )
            < 0.00001
        )
        t.click("#earthRegion")
        t.click("#earthSave")
        ev("closeLab();qc();reviewGate()")
        t.fill("#planY", "100,179,1")
        t.fill("#planX", "500,599,1")
        t.click("#boundaryTools summary")
        for mode, code in [("xy", 32631), ("utm", 32630), ("geo", 4326)]:
            tr = Transformer.from_crs(32631, code, always_xy=True)
            lines = ["ring,longitude,latitude" if mode == "geo" else "ring,x,y"]
            for name, a, c, d, e in [
                ("boundary", 10, 69, 10, 89),
                ("exclude1", 30, 39, 40, 59),
            ]:
                for i, k in [(a, d), (c, d), (c, e), (a, e)]:
                    x, y = tr.transform(
                        200000 + 20 * i - 15 * k, 6000000 + 15 * i + 20 * k
                    )
                    lines.append(f"{name},{x:.12f},{y:.12f}")
            t.select_option("#vertexMode", mode)
            if mode == "utm":
                t.fill("#vertexCode", "32630")
            if mode != "xy":
                t.fill("#surveyCode", "32631")
            t.fill("#boundaryText", "\n".join(lines))
            t.click("#checkGate")
            assert "Confirm" in t.inner_text("#warning")
            t.check("#confirmGrid")
            if mode == "geo":
                t.locator("#registration").evaluate(
                    "el=>el.scrollIntoView({block:'center'})"
                )
            t.click("#checkGate")
            assert ev(
                "selectionGrid.total===4600 && extraEvidence['Occupied bins']===4600 && extraEvidence['Traces outside footprint']===3400"
            )
            assert ev("selectionGrid.mask.rings.get('boundary')") == [
                [110, 510],
                [169, 510],
                [169, 589],
                [110, 589],
            ]
            print(ev("selectionGrid.stats()"))
        t.locator("#gateResult").scroll_into_view_if_needed()
        with t.expect_download() as x:
            t.click("#gridCsv")
        x.value.save_as("grid.csv")
        with t.expect_download() as x:
            ev("clientReport()")
        x.value.save_as("report.html")
        r = b.new_page(viewport={"width": 1300, "height": 1000})
        r.set_content(open("report.html").read())
        r.get_by_text(
            "Coordinate conversion", exact=True
        ).first.scroll_into_view_if_needed(timeout=3000)
        r.screenshot(path="report.png")

        assert "EPSG:4326" in open("report.html").read()
        import csv

        rows = list(csv.DictReader(open("grid.csv")))
        assert float(rows[2]["Input X or longitude"]) == float(lines[1].split(",")[1])
        assert "Survey location" in open("report.html").read()
        ev("H.setInt32(180,12345,D.little)")
        t.click("#checkGate")
        assert "fit exceeds" in t.inner_text("#warning"), t.inner_text("#warning")
        print("Coordinate checks passed")

        ev("D.text='C01 NO PROJECTION';surveyLocation()")
        assert "Which region" in t.inner_text("#earthHelp")
        t.locator("#earthView").click(
            position={
                "x": ev("$('earthView').clientWidth*0.501"),
                "y": ev("$('earthView').clientHeight*0.2"),
            }
        )
        assert t.input_value("#earthCode") == "32631"
        assert ev("headerProjection('EPSG:32631 EPSG:32731').code") == ""
        assert ev("headerProjection('WGS 84 UTM zone 31 South').code") == "32731"
        print("Earth checks passed")
        ev("""()=>{
        surveyLocations.delete(D)
        D.text='C01 EPSG:4326'
        for(let j=0;j<D.count;j++){
          H.setInt16(j*240+88,2,D.little)
          H.setInt32(j*240+180,-36000,D.little)
          H.setInt32(j*240+184,-1080000,D.little)
        }
        surveyLocation()
        }""")
        assert "-30.000000° latitude, -1.000000° longitude" in t.inner_text(
            "#earthSummary"
        )
        ev("D.text='C01 EPSG:32631';surveyLocation()")
        assert "linear XY" in t.inner_text("#earthStatus")
        ev("D.text='C01 EPSG:32631 EPSG:32731';surveyLocation()")
        assert not t.input_value("#earthCode") and t.is_disabled("#earthSave")
