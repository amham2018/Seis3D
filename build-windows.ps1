# Run on Windows with Python 3.12 and the WebView2 runtime.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
python -m venv .venv
if ($LASTEXITCODE) {throw 'Python setup failed'}
$python = '.\.venv\Scripts\python.exe'
& $python -m pip install pywebview pyinstaller
if ($LASTEXITCODE) {throw 'Dependency installation failed'}
& $python -m PyInstaller --noconfirm --onefile --windowed --name Seis3D --add-data "index.html;." --add-data "studio.js;." --add-data "deliverable.py;." --add-data "IMPORT.md;." --add-data "interpret.js;." --add-data "appearance.js;." --add-data "manifest.webmanifest;." --add-data "sw.js;." --add-data "icon192.png;." --add-data "icon512.png;." --add-data "LICENSE.txt;." desktop.py
if ($LASTEXITCODE) {throw 'Desktop build failed'}
