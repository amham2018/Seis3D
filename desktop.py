"""Local desktop host for Seis3D. No upload endpoints or remote APIs."""
import argparse
import http.server
from pathlib import Path
import sys
import threading
import webbrowser

ROOT = Path(__file__).resolve().parent
FILES = {"/" + name for name in ("index.html", "delta.js", "studio.js", "proj4.js", "coordinates.js", "earth.js", "location.js", "formats.js", "exchange.js", "h5wasm.js", "h5core.wasm", "containers.js", "zfp.wasm", "parquet.js", "THIRD_PARTY.txt", "interpret.js", "tie.js", "fault.js", "recovery.js", "cmp.js", "sps.js", "signal.js", "appearance.js", "sw.js",
         "manifest.webmanifest", "icon192.png", "icon512.png", "LICENSE.txt")}

class Static(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_head(self):
        self.path = self.path.split("?")[0]
        if self.path == "/":
            self.path = "/index.html"
        if self.path not in FILES:
            return self.send_error(404)
        return super().send_head()

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", action="store_true")
    parser.add_argument("--serve", action="store_true")
    args = parser.parse_args()
    with http.server.ThreadingHTTPServer(("127.0.0.1", 8173), Static) as server:
        url = "http://127.0.0.1:8173/"
        if args.browser or args.serve:
            print(url)
            if args.browser:
                webbrowser.open(url)
            server.serve_forever()
        else:
            import webview
            threading.Thread(target=server.serve_forever, daemon=True).start()
            webview.create_window("Seis3D", url, width=1440, height=920, min_size=(800, 600))
            webview.start(private_mode=False, storage_path=str(Path.home() / ".seis3d"))
            server.shutdown()
