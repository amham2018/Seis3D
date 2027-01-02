"""Run the Seis3D import acceptance checks on an isolated loopback server."""
import argparse
import hashlib
import http.server
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import re
import shutil
import signal
import subprocess
import sys
import threading
import time

from desktop import FILES, ROOT, Static

try:
    import psutil
except ImportError:
    psutil = None

REQUIRED = set("""
appearance attributes boundary compute coordinates delivery desktop fold fold_scan gate_stream spectral frequency analytic line_batches volume_batches window_batches spectral_batches slope_tiles slope_scale gain_map rms_engine signal vds_import band_power record_review header_copy sps_review cmp_flow fault_sticks well_tie recovery gather_search grid import_matrix
integrity interface interpret layouts line_geometry linked numpy_axes fortran numpy_pair precision project receiver region rev2_layout roundtrip
exchange scan scene sector semblance discontinuity structure_scale image_export method_browser presets preset_transfer setup slope slope_margins workbench result profiles toolbar filter gate_span stream_rms rms_grid margins inline_window shot_lines viewer views section_views region_recall region_picks horizon_backup layer_merge gate_display gate_tiles gate_export gate_compare review_desk delta wiggle workspace
""".split())
FIXTURES = {
    'f3.sgy': '6008d05547c6b8f6050cea7ca4683f1be3fac260235cad47eb5e61ee05d2ce23',
    'viking_small.segy': '472c0ccf4577ab94e021ff82726cc8bfae8f894bf0de889d28289a7030fa4eed',
    'F3_seismic.npy': '178820f437ff6706bc39e9b8a941537bcabdabf746559b7ba9ac71f1de47aa89',
}


class Quiet(Static):
    def log_message(self, *args):
        pass


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def packages():
    versions = {}
    for name in ('numpy', 'playwright', 'pyproj', 'pyarrow', 'segyio', 'pyzgy', 'zfpy', 'psutil'):
        try:
            versions[name] = importlib.metadata.version(name)
        except importlib.metadata.PackageNotFoundError:
            versions[name] = None
    return versions


def measure(command, log, timeout):
    """Sample summed process-tree RSS. Shared pages can be counted repeatedly."""
    start = time.monotonic()
    peak = 0
    env = dict(os.environ, PYTHONOPTIMIZE='0', PYTHONUNBUFFERED='1')
    with log.open('x') as out:
        proc = subprocess.Popen(command, cwd=ROOT, env=env, stdout=out,
                                stderr=subprocess.STDOUT, start_new_session=os.name=='posix')
        try:
            while proc.poll() is None:
                if time.monotonic()-start >= timeout:
                    break
                if psutil:
                    try:
                        root = psutil.Process(proc.pid)
                        rss = sum(p.memory_info().rss for p in [root]+root.children(recursive=True))
                        peak = max(peak, rss)
                    except psutil.Error:
                        pass
                time.sleep(.25)
        finally:
            timed_out = proc.poll() is None
            if timed_out:
                try:
                    if os.name == 'posix':
                        os.killpg(proc.pid, signal.SIGKILL)
                    else:
                        proc.kill()
                except ProcessLookupError:
                    pass
                proc.wait()
    text = log.read_text(errors='replace')
    missing = re.search(r"ModuleNotFoundError: No module named '([^']+)'", text)
    status = 'timeout' if timed_out else 'pass' if proc.returncode == 0 else 'missing dependency' if missing else 'fail'
    result = dict(status=status, seconds=round(time.monotonic()-start, 3),
                  peak_tree_mib=round(peak/2**20, 1) if peak else None, log=log.name)
    if missing:
        result['module'] = missing.group(1)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fields', type=Path, required=True, help='Directory with the three public reference files')
    parser.add_argument('--output', type=Path, required=True, help='New private directory outside the checkout')
    parser.add_argument('--timeout', type=int, default=300, help='Seconds allowed per script')
    args = parser.parse_args()
    target = args.output.resolve()
    if target.is_relative_to(ROOT) or target.exists() or args.timeout < 1:
        parser.error('Choose a new output directory outside the repository and a positive timeout.')
    target.mkdir(mode=0o700)
    tests = sorted({f'test_{name}.py' for name in REQUIRED} | {p.name for p in ROOT.glob('test_*.py')})
    assets = {name: digest(ROOT/name[1:]) for name in sorted(FILES)}
    chrome = shutil.which('chromium')
    results = {}
    report = dict(schema='seis3d.acceptance.v1', passed=False, python=platform.python_version(),
                  platform=platform.system(), packages=packages(), assets=assets, checks=results,
                  chromium=subprocess.check_output([chrome,'--version'],text=True).strip() if chrome else None)

    def write():
        temp = target/'progress.tmp'
        temp.write_text(json.dumps(report, indent=2)+'\n')
        temp.replace(target/'report.json')

    write()
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), Quiet) as server:
        url = f'http://127.0.0.1:{server.server_port}/'
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            for name in tests + list(FIXTURES):
                field = name in FIXTURES
                script = ROOT/('validate_field.py' if field else name)
                path = args.fields.resolve()/name
                if not script.is_file():
                    result = dict(status='missing script')
                elif field and not path.is_file():
                    result = dict(status='missing fixture')
                elif field and digest(path) != FIXTURES[name]:
                    result = dict(status='fixture mismatch')
                elif not chrome:
                    result = dict(status='missing dependency', module='chromium')
                else:
                    # Existing fixtures use Nordbank axes and counts. Exercise the new default separately.
                    start = url if name in ('test_delta.py', 'test_setup.py', 'test_analytic.py', 'test_line_batches.py', 'test_volume_batches.py', 'test_window_batches.py', 'test_spectral_batches.py', 'test_slope_tiles.py', 'test_gain_map.py', 'test_rms_engine.py', 'test_band_power.py') else url+'#nordbank'
                    params = [str(path.parent), url, name] if field else [start]
                    result = measure([sys.executable, str(script), *params], target/(name+'.log'), args.timeout)
                results[name] = result
                print(name, result, flush=True)
                write()
        finally:
            server.shutdown()
    report['assets_unchanged'] = all(digest(ROOT / k[1:]) == v for k,v in assets.items())
    report['passed'] = report['assets_unchanged'] and all(r['status']=='pass' for r in results.values())
    write()
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    sys.exit(main())
