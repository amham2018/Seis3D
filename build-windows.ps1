# Run on Windows with Python 3.12 and the WebView2 runtime.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
python -m venv .venv
if ($LASTEXITCODE) {throw 'Python setup failed'}
$python = '.\.venv\Scripts\python.exe'
& $python -m pip install pywebview pyinstaller
if ($LASTEXITCODE) {throw 'Dependency installation failed'}
& $python -m PyInstaller --noconfirm --onefile --windowed --name Seis3D --add-data "index.html;." --add-data "studio.js;." --add-data "proj4.js;." --add-data "coordinates.js;." --add-data "earth.js;." --add-data "location.js;." --add-data "formats.js;." --add-data "zfp.wasm;." --add-data "parquet.js;." --add-data "THIRD_PARTY.txt;." --add-data "interpret.js;." --add-data "appearance.js;." --add-data "manifest.webmanifest;." --add-data "sw.js;." --add-data "icon192.png;." --add-data "icon512.png;." --add-data "LICENSE.txt;." desktop.py
if ($LASTEXITCODE) {throw 'Desktop build failed'}
