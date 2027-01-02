# Seis3D 4.64.0 · Survey workstation

[Open the viewer](https://amham2018.github.io/Seis3D/) · [Deployment settings](https://github.com/amham2018/Seis3D/settings/pages) · [Proprietary evaluation license](LICENSE.txt)

This public repository contains proprietary software. All rights reserved. Check the license before using it. Survey files are read in your browser. Keep originals and verify header definitions, timing, axes and exported samples against a known reference before using results operationally.

## 4.64.0 · Synthetic well tie

[Illustrated guide](docs/feature-log/4.64.0.pdf) · [Open Pelican Delta](https://amham2018.github.io/Seis3D/#delta) · [Validation and benchmark gaps](ACCEPTANCE.md#professional-workflow-benchmarks)

1. Choose **Interpret → Synthetic well tie → Delta sand example**. On inline 1132, crossline 2140, set **Pick TWT** to **1204 ms**. Compare the modeled sand top with the original trace. The tracks share a two-way time axis. The overlay scales the synthetic and seismic independently to their absolute peaks.
2. Press **+** next to the trace number. The same vertical model now faces crossline 2141. The peak moves from 0 to −4 ms. The applied shift stays at zero. On a grid the buttons step across the inline, stopping at gaps. On a line they follow loaded trace order.
3. Click the lag curve or choose **Use peak |r|** to apply the lag with the largest absolute Pearson correlation. Positive shifts delay the synthetic. A negative correlation warrants a polarity check. **Reverse synthetic** changes the modeled wavelet sign only.
4. Click a track or enter a time to select the nearest gated sample. **Survey review** links a grid pick to the four views. **Open trace** jumps to the original trace and sample. **Export tie JSON** includes the layer table, sampling, trace ID, coefficients, scan before polarity reversal and aligned synthetic. Keep this private with the original data. Export before leaving the survey. The JSON is a report without project restore.

For your own well, select the seismic trace at the well location, then use **Load CSV** or paste a comma-separated table with the exact header below. Each row defines properties from that top to the next. Enter the first top's two-way time in the seismic datum. Check units and location manually. There is no automatic spatial match.

```csv
TVD_m,Vp_m_s,Rho_g_cc
990,2200,2.30
1173,3200,1.87
1333,2400,1.90
1376.2,3200,1.81
```

The Delta example uses a first top at 938.181818 ms and a 26 Hz zero-phase Ricker wavelet. These illustrative properties model three interfaces. The seismic also contains other events and noise. Use 2–2000 increasing vertical depths, a uniform time trace, 16–8192 gated samples and a scan of 1–256 sample intervals each way. The last velocity extends below the last top. This vertical normal-incidence approximation omits deviated paths, checkshot corrections, transmission losses, multiples and estimated wavelet phase. A high correlation can also result from cycle skipping.

To reproduce the polarity example in the guide, run `python test_well_tie.py --fixture tie-example` with the test dependencies. This creates a new folder. Open **Vertical.sgy → Skip · use defaults**, choose **Trace plot** and enter trace **121**. In **Interpret → Synthetic well tie**, load **Vertical.csv**. Use a 240 ms first top, 25 Hz peak, 220–740 ms gate and ±40 ms scan. Choose **Model and correlate**. Expect a negative peak at +12 ms. Choose **Use peak |r|** and **Reverse synthetic**. The synthetic then matches this idealized fixture.

## 4.63.0 · Fault sticks in linked seismic views

[Illustrated guide](docs/feature-log/4.63.0.pdf) · [Open Pelican Delta](https://amham2018.github.io/Seis3D/#delta) · [Benchmark evidence](ACCEPTANCE.md#professional-workflow-benchmarks)

1. In **Survey explorer**, choose **Growth fault → Go**. Open **Interpret → Fault sticks**. On inline **1116**, click along a break or use **Append** with the following crossline and zero-based sample pairs in order.
   `(2098, 170) (2101, 203) (2107, 266) (2113, 327) (2120, 385) (2129, 461)`
2. Select **3 → Survey review**. Look for the stick on the inline and in the 3D intersection, with crossing markers on crossline **2107** and the **1064 ms** slice. Open the editor again and choose **Open trace** to inspect source trace **37344**.
3. Advance to inline **1117** with **+**. Append `(2099, 170) (2108, 266) (2120, 385) (2129, 461)`. Use **Rename** to label the stick. A new line starts a separate stick. Use the list to resume an existing one. Multiple samples on the same trace are allowed.
4. **Save sticks** downloads a private JSON file. Save before reloading, remapping or switching surveys. Reopen the same data with the same name and grid, then choose **Open sticks**. Check the verified counts before choosing **Replace sticks**. **Undo** reverses up to ten edits, including replacement. The fingerprint checks for mismatches and cannot authenticate a file's creator.

These illustrative picks follow the original amplitude section. The editor uses an independent sampled 99th percentile clip. Straight segments connect picks in bin and sample space. The 3D overlay draws in front of the intersection planes. There is no interpolated surface, automatic fault detection or solid volume overlay. Sticks are separate from project recovery and saved views.

Use a rectangular, fully populated grid with regular labels and uniform sampling. The editor supports up to 8192 bins or samples per axis, 8 million cells per vertical section, 64 sticks and 5000 vertices. Backup imports are limited to 2 MiB. Keep a copy of the original survey.

## 4.62.0 · Project recovery for SEG-Y header edits

Choose **Project → Project recovery** or **Survey → Edit headers → Project recovery**. Give the current survey and edit stage a label, then choose **Capture current**. Capture each survey before switching files. Choose **Save recovery** to download all checkpoints together before closing or reloading the tab.

Open the original SEG-Y, choose **Project → Project recovery → Open recovery** and select the saved JSON. Review the matching checkpoint, compare the grid, timing and units, and page through all changed header bytes. Byte and trace numbers start at 1. The table shows hexadecimal values in file order. Confirm the review and choose **Restore edits**. Use **Save edited copy** in the header editor to write a new SEG-Y, or **Undo edit** to reverse the restore in one step. Open the next original to review another checkpoint. If multiple checkpoints share a source, select the intended label.

A rename is allowed. A changed source, different recorded settings, protected bytes, conflicting original values or existing net edits block restoration. The check reads the entire original locally and compares its block fingerprint. Checksums detect accidental changes. Only open trusted recovery files. They include source names, survey details and changed bytes. Keep them private.

The separate **Download project JSON** command still writes a metadata report. Recovery v1 contains applied net header changes across all selections. It omits samples, pending input, processing, picks, layouts, undo history and file handles. Choose the same import settings before restoring. The original-format copy limits apply, including a complete supported SEG-Y of at most 128 MiB and 100,000 traces. Use localhost or HTTPS. Maximum 16 checkpoints, 100,000 changed bytes each and 8 MiB total per file.

To reproduce the [illustrated walkthrough](docs/feature-log/4.62.0.pdf), run this snippet at the repository root with the [test dependencies](ACCEPTANCE.md) installed.

```python
from pathlib import Path
from test_recovery import survey
for region, order in [("North", ">"), ("South", "<")]:
    folder = Path("Recovery-" + region)
    folder.mkdir()
    (folder / "Shelf.sgy").write_bytes(survey(order))
```

For each file, use **Skip · use defaults** on import. In the header editor, set instrument gain constant (byte 121) to 36 for North and 48 for South on all traces. Filter to traces 1–8 and set initial instrument gain (byte 123) to 17. Capture each checkpoint with the region in its label. Save recovery, reload and try a renamed copy of the North original. Each synthetic survey should show 104 changed bytes across 96 traces. The gain values are test markers only.

## 4.61.0 · CMP velocity analysis and stack

Choose **Process → CMP velocity and stack** to open the built-in reference gather without replacing the current survey. The input, NMO result, semblance spectrum, live fold and mean stack share a time axis. Compare **Zero → Scan** against **Reset → Scan** to see the effect of the known residual statics. Select **Peak at time** at 480 ms to recover 2200 m/s. Click the spectrum or type a time and trial velocity and choose **Apply pick**. The dashed curve predicts the arrival on each original trace, including its residual shift. Columns follow offset rank, so their physical spacing may vary.

For field work select **Loaded SEG-Y**, enter the CDP and choose **Read gather**. Verify the midpoint convention, signed offset units and acquisition mode first. The analysis reads all original records matching the ensemble number at byte 21, sorted by signed metre offset at byte 37. Display filters and processed samples are ignored. A repeated ensemble number on unrelated lines would mix them. Supply only files where the number uniquely identifies a single CMP. **Read gather** resets corrections. The SEG-Y input starts with zero residuals. Enter the desired corrections by original trace number and scan again. Positive corrections delay an event. Header statics are never automatically reapplied.

**Save flow + stack** writes JSON with trial parameters, picked sample and constant velocity, trace IDs, offsets, signed shifts, input fingerprint, mean stack and live fold. Keep the file private. Open the same survey before choosing **Replay JSON** for SEG-Y. Replay checks the selected gather and recomputes both arrays. The fingerprint covers the decoded gather and timing, not unrelated traces or all source headers. Exact comparisons may reject different numerical implementations. Use HTTPS or localhost.

This CPU workflow requires complete, fixed-length, metric acquisition SEG-Y with uniform timing, nonnegative delay, matching trace sample counts and intervals, and trace codes 0 or 1. Confirm live traces independently. Limits are 256 traces, 8192 samples per trace, at least three distinct absolute offsets, 2–301 velocity trials and 16 million sample evaluations. One constant velocity applies to the gather. There is no survey-wide stack or automatic static estimation.

To reproduce the loaded example with the [test dependencies](ACCEPTANCE.md), run the following at the repository root. Open Mesa.sgy using **Skip · use defaults** and read CDP 704. Enter the printed corrections in trace order.

```python
from test_cmp_flow import fixture, segy
with open("Mesa.sgy", "xb") as f:
    f.write(segy())
print(fixture()[2].tolist())
```

[Illustrated walkthrough](docs/feature-log/4.61.0.pdf) · [Workflow evidence and gaps](ACCEPTANCE.md#professional-workflow-benchmarks)

## 4.60.0 · SPS geometry review

Open a complete acquisition SEG-Y and choose **QC → SPS geometry review**. Select local SPS source (S), receiver (R) and relation (X) files. Check that the files share the same metric grid and datum. Choose **Compare**. The review reads all original trace headers regardless of display filters. It does not change the survey or transform coordinates.

**Plan extent** fits the located SPS bins. **Full extent** includes recorded outliers. **Bin table** ranks the largest absolute fold differences first. Select a bin to inspect channels with either a planned or recorded midpoint there. Under **Trace review**, choose **Exceptions** or **Missing traces**. Select a field record and channel to compare station coordinates, horizontal distances and grid azimuths. **Open trace** goes to the recorded trace when present. **Review JSON** saves all results including file names and coordinates. Keep it private.

The reader accepts a subset of [SEG SPS 2.1](https://seg.org/wp-content/uploads/2025/11/seg_sps_rev2.1.pdf) (record layouts on pages 10–11 and definitions on pages 20 and 23). Use fixed ASCII columns, H00 SPS 2.1 and H20 metre headers in each file. If present, H201 must indicate factor 1. Supply one instrument and source per field record, one recording and component, consecutive ascending channels and uniformly spaced receiver IDs in either direction. F10.2 identifiers and F9.1 / F10.1 coordinates without decimal points use implied decimals. Confirm the recording numbers and channels correspond to trace bytes 9 and 13. Use binary measurement system 1 and trace coordinate units 1. Each SPS file is limited to 6 MiB. The limits are 50,000 points per point file, 50,000 expanded channels and 50,000 traces.

To generate the synthetic example, run this Python snippet at the repository root with the [test dependencies](ACCEPTANCE.md) installed. It creates four new files and refuses to overwrite existing ones.

```python
from test_sps_review import fixture
data, files, *_ = fixture()
with open("Meridian-QC.sgy", "xb") as f:
    f.write(data)
for kind, blob in files.items():
    with open("Meridian." + kind.lower() + "ps", "xb") as f:
        f.write(blob)
```

[Illustrated walkthrough](docs/feature-log/4.60.0.pdf) · [Workflow evidence and gaps](ACCEPTANCE.md#professional-workflow-benchmarks)

## 4.59.0 · Selective trace header edits

Use **Survey → Filter & sort** to select trace numbers. Open **Survey → Edit headers**. Choose a standard word or enter a one-based start byte and data type. The byte ruler, raw values and proposed hex bytes follow the selection. Display scale does not change the bytes written. Check the entire field against the delivery specification, especially for nonstandard layouts. **Apply to selection** updates the in-memory headers. **Undo edit** retains up to eight operations in this session.

**Save edited copy** includes every applied header change across filters. The file keeps its original record order, sample bytes, existing count conflicts and unselected records. Clear or apply pending input before saving. Check the copy independently. A metadata edit can change how other software interprets samples even though their bytes stay identical. Processing is excluded. Standard Export regenerates headers for a subset and can change precision.

The copy command shares the original-file limits below. It excludes cached surveys, windows, variable records, SU and revision 2. Standard geometry, trace identity, timing and active mapping overlaps are read-only. These guards cannot identify custom vendor definitions. [Illustrated edit and copy guide](docs/feature-log/4.59.0.pdf) · [Workflow evidence](ACCEPTANCE.md#professional-workflow-benchmarks)

## 4.58.0 · Review and reconcile SEG-Y record lengths

Choose **Run QC → Review record lengths** or **Edit headers → Review record lengths**. Group records by sample count and unit code. Select a trace to compare the original count and proposed bytes. Offsets are zero-based from the start of the file. **Open trace** links to the waveform. **Review JSON** includes the original file name, raw coordinate words and record details. Treat that report as survey data.

Verify the fixed layout against the acquisition or delivery specification. After confirmation, **Save SEG-Y copy** replaces every missing or conflicting trace count at bytes 115–116 with the binary count. All other bytes stay intact. This uses the **entire original file**. Selection, table filters, session edits and processing do not apply. Reopen the copy to confirm the result. Angular warnings use coordinate codes 2 and 3, with CDP positions in stacked revision 1 mode and source/receiver positions in acquisition mode. No CRS correction is attempted.

Supported here are complete original .sgy or .segy files through 128 MiB and 100,000 traces, revision 0 or fixed revision 1, 3,600-byte file header, formats 1, 2, 3, 5 or 8 and an exact binary count and stride match. Variable records, windows and caches are excluded. Matching file size alone cannot establish the correct interpretation.

[Illustrated guide](docs/feature-log/4.58.0.pdf) · [Workflow evidence and gaps](ACCEPTANCE.md#professional-workflow-benchmarks)

To reproduce the example with the test dependencies installed, run the following from the checkout in a directory where Shelf-96.sgy does not already exist.

```sh
python -c "from test_record_review import synthetic; open('Shelf-96.sgy','xb').write(synthetic('>'))"
```

## 4.57.0 · Map spectral band power

In [Pelican Delta](https://amham2018.github.io/Seis3D/#delta), open **QC → Signal diagnostics**. Enter samples **80–207**, turn on **Band power**, enter **15–35 Hz** and choose **Run analysis**. The 77,361 synthetic traces average 64.71% in this band. Pick a map cell and use the arrow keys to compare spectra. Sort by **Highest band power**, switch to **Waveform** and choose **Open trace**. [Illustrated walkthrough](docs/feature-log/4.57.0.pdf)

Each percentage measures a trace's share of non-DC power. The CPU removes the gate mean, applies a symmetric Hann taper and pads to the next power of two. Positive FFT bins count twice except Nyquist. Both band edges include bin centers. The chart shows relative magnitude. The map displays the maximum share per display cell when reduced. Grid indices do not represent physical distances. Review **Trace CSV** for every loaded trace and **Review JSON** for bin settings, counts and flagged traces.

Only complete finite gates of 8–1,048,576 samples with nonzero AC power qualify. Units follow the vertical axis in Hz, cycles/m or cycles/sample. Compare identical gates and sampling. Short windows limit frequency resolution. This analysis covers loaded originals only. The local desktop launcher now serves the diagnostics module for offline startup.

## 4.56.0 · Signal diagnostics and field data import

[Illustrated diagnostics, SEG-D and OpenVDS guide](docs/feature-log/4.56.0.pdf)

Choose **QC → Signal diagnostics** or **Run QC → Signal diagnostics**. Set an inclusive sample gate and the RMS ratio, then run analysis. Choose a finding to filter traces, or pick a map cell. Switch between waveform and spectrum and select **Open trace** to continue in the workstation. The spectrum removes the mean, applies a Hann window and zero-pads to the next power of two. The reported peak excludes DC. Depth and index data use spatial frequency and cycles per sample respectively.

Diagnostics use all original loaded traces. Table filters and processed layers do not change the input. A window or extract only covers that subset. Use **Survey scan** separately for supported whole-file checks. CSV includes all assessed traces, while JSON includes the source, settings, counts and findings. Review threshold flags against the acquisition and processing specifications. Repeated peaks alone cannot establish clipping.

**SEG-D** now lists up to 256 concatenated compatible records for individual loading. Check the selected shot, sample interval and record count. Experimental 8036 and 8038 read signed big-endian integers. 8058 and 8080 read big-endian IEEE floats. Amplitudes become float32, so large integers and doubles may round. No instrument gain correction, navigation or geometry reconstruction is applied. Only the fixed-length Sercel-style layout in the format table is supported.

**Local OpenVDS conversion** supports additional SDK-readable volumes, including ZIP compression. In a Python 3.12 virtual environment with enough space for a float32 copy, run these commands on a trusted local file.

```sh
python -m pip install numpy openvds==3.4.9
python vds_import.py input.vds decoded
```

Open **survey.npy** and **survey.npy.json** together. Review **qc.json** separately. The converter expects Sample/Time/Depth, Crossline, Inline in SDK order, regular coordinates, vertical units ms, s or m, and scalar Amplitude in channel zero. It applies a per-trace Trace mask when present and converts declared missing samples to NaN. Without that mask, absent traces may be indistinguishable from live data. It omits world coordinates, auxiliary channels and raw trace headers. The input remains unchanged. Conversion cannot recover detail lost to lossy encoding.

Tests use synthetic data. Run `python test_signal.py http://localhost:8100/#nordbank` against a local server with Chromium and Playwright. For the OpenVDS round trip run `python test_vds_import.py` with SEGYImport on PATH. These checks cover specific layouts and do not certify vendor compatibility.

## 4.55.0 · Audit WebGPU Window RMS and CPU restarts

[Illustrated guide](docs/feature-log/4.55.0.pdf) · [Try Pelican Delta](https://amham2018.github.io/Seis3D/#delta)

Open **Process → Attributes → Window RMS**, choose **WebGPU**, set radius 12 and minimum valid 75%, then **Apply**. Pause at trace boundaries or cancel to keep the previous layer. The worker reuses an input buffer of up to 1 MiB for supported traces. The original, any previous result, the pending output and the packed volume mask still need memory.

**Result QC → Inspect largest relative error** opens the bin and sample with the largest difference among up to 17 direct CPU checks per tile. The check requires matching blanks, exact zero for a zero reference and relative error at most 1e-5 otherwise. The map also computes a fresh direct reference at each selected valid gate. The largest sampled error is not a bound on the entire volume.

If the adapter fails, a check fails, the radius exceeds 64, a trace exceeds 262,144 samples or finite nonzero amplitudes fall outside 1e-16 to 1e16 in magnitude, the worker discards partial results and starts over on CPU. **Save QC JSON** and **RMS gate map → Save slice NPZ** record the final engine. On fallback, `rmsChecks` describes the discarded attempt. Its `worst` trace index and sample are zero-based in loaded record order. Software adapters may be slower than CPU. Hardware speed and accuracy require separate device tests.

## 4.54.0 · Find gain limits in a 3D survey

[Illustrated guide](docs/feature-log/4.54.0.pdf) · [Try Pelican Delta](https://amham2018.github.io/Seis3D/#delta)

Choose **Process → Attributes → RMS AGC**. Set radius 12, minimum valid 75% and gain limit 2×. Apply, open **RMS gate map** under the A/B controls and enter sample 130. Click **Gain limited** to visit the next amber bin. Compare the shaded gate on the original and processed traces. Choose **Layer B values** for the amplitude slice. Arrow keys on the map move between bins and Left or Right on the trace changes the sample. **Locate in survey** transfers the position to Survey review and shows B.

AGC divides the original sample by the greater of local RMS and trace RMS divided by the gain limit. A limit of zero removes the floor. The gain readout is relative to whole-trace RMS normalization. Zero-energy gates yield zero. A missing center takes precedence over insufficient valid coverage. Both leave a blank. Coverage uses the available interval at trace ends. **Window RMS** on CPU has the same gate audit without gain limiting.

**Result QC** counts all loaded samples. **Save slice NPZ** exports a single loaded grid in ascending inline and crossline order, up to three million bins. Read `seis3d_rms_json` as UTF-8 bytes for the zero-based sample, inclusive gate, units, status labels and counts. `source_trace` starts at one, with zero for a hole. `original` and `result` retain unclipped float32 samples, including NaNs. `status` indexes the labels. Large maps may skip small features on screen. The counts and export retain every bin. This audit covers CPU batches on loaded volumes and adds two bits per sample.

## 4.53.0 · Compare signed structural slopes

[Illustrated guide](docs/feature-log/4.53.0.pdf) · [Try Pelican Delta](https://amham2018.github.io/Seis3D/#delta)

Choose **Attributes → Inline slope** or **Crossline slope** and apply. In Survey review, keep **Fixed attribute scale** checked. Blue means earlier samples, orange means later samples toward increasing line numbers, ivory indicates zero and gray marks missing data. The scale starts at the search limit. Use the same **Range ±** in samples per bin to compare both directions. A narrower range changes the colors only.

The linked inspector converts slope to vertical shift per bin when the native time or depth interval is known. This index-based measure does not determine a physical dip angle. **Result QC → Save QC JSON** records the signed range and counts beyond each end separately from rejected samples. Use **PNG → Include attribute color key** for a labeled export in density or slice views.

## 4.52.0 · Inspect structural slope before processing

[Illustrated guide](docs/feature-log/4.52.0.pdf) · [Try Pelican Delta](https://amham2018.github.io/Seis3D/#delta)

Open **Attributes → Inline slope** or **Crossline slope** at Channel bend. Set radius 8 and search ±2. Click a lag or use the arrow keys to align three original traces. The lower plot shows the weaker of the two neighbor correlations. Enter returns to the peak. Trial shifts affect the preview only.

**Apply** fits a parabola around each accepted peak. Positive slope means increasing sample index toward increasing line numbers. Values are samples per bin. Use a regular poststack grid. A gap, insufficient variance, a correlation below 0.65, a peak at the search limit or an ambiguous or flat maximum can leave a blank.

CPU processing uses overlapping tiles and retains the full output in memory. Pause, resume or cancel in the status bar. Use **Result QC → Save QC JSON** for settings and rejection counts. Adjacent file inlines, when enabled, are read on Apply. The preview uses loaded bins only.

## 4.51.0 · Inspect a Hann gate and map spectral phase

[Illustrated guide](docs/feature-log/4.51.0.pdf) · [Try Pelican Delta](https://amham2018.github.io/Seis3D/#delta)

Choose **Attributes → Spectral phase** at the channel bend. Enter a radius of 16 samples and a target of 38 Hz. The dashed marker shows the request. The highlighted bin is the frequency used across the loaded window, 39.0625 Hz at 4 ms sampling. Click the trace or use the arrow keys to move the preview without moving the survey cursor. **At cursor** returns to the selected sample.

Choose **Apply** for phase or switch to **Spectral amplitude** first. The CPU processes whole traces in batches. Pause, resume or cancel from the status bar. The full output stays in memory. For phase, use the fixed cyclic scale and **Result QC → Save keyed PNG**. The QC JSON records the gate, frequencies and blank counts.

Both methods require uniform time sampling and complete gates. Gaps include missing endpoints. Phase is the cosine phase at the gate center and is blank when the magnitude is at or below 0.1% of the weighted absolute sum. Nearby frequencies can leak into the selected bin. Large jobs may need a shorter gate or smaller region.

## 4.50.0 · Inspect RMS gain and window statistics

[Illustrated guide](docs/feature-log/4.50.0.pdf) · [Try Pelican Delta](https://amham2018.github.io/Seis3D/#delta)

Choose **Process → Attributes → RMS AGC**. On Pelican Delta set radius to 12 samples, minimum valid to 75% and gain limit to 2×. The input, output and relative gain have independent vertical scales. Enter a sample, click the plot or use the arrow keys. Choose a full trace or 129 or 65 samples. The survey cursor stays in place.

Relative gain is full-trace RMS divided by local RMS, capped at the selected limit. A zero limit disables capping. The limit controls amplification relative to full-trace RMS normalization. Output amplitudes can exceed the limit. Zero-energy gates produce zero with undefined gain. Missing centers and gates below the coverage threshold stay blank. **QC → Result QC → Save QC JSON** records limited samples, affected traces and zero RMS gates under `parameters.gainQC`. Only valid, positive-energy gates where the cap reduced gain count as limited.

The same preview shows Window RMS, Mean absolute amplitude, Window energy and Amplitude standard deviation. All use original samples. Preview supports traces up to 262,144 samples. The CPU worker processes whole traces with a reusable 2 MiB input buffer or one longer trace. **Pause** stops between batches. **Cancel processing** preserves the previous result. Keep memory available for the original, previous and pending results, gate workspace and browser overhead.

Experimental WebGPU remains available for Window RMS. Its preview uses the CPU. The GPU route and its automatic fallback retain their existing memory requirements and cancellation controls. Result QC records the engine used.

## 4.49.0 · Inspect and process 3D structural attributes

[Illustrated guide](docs/feature-log/4.49.0.pdf) · [Try Pelican Delta](https://amham2018.github.io/Seis3D/#delta)

Open **Process → Attributes → 3D discontinuity** or **3D semblance**. Each row in the preview represents one inline. Each column represents a crossline. Read the traces from left to right on a shared amplitude scale. The center trace is highlighted. Enter a sample to move the shaded gate independently of the survey cursor. Hover over a trace for the source record and amplitude.

Set **Radius** to 3 samples, **Minimum bins** to 7 and **Minimum complete** to 75%. At the Pelican Delta channel bend (IL 1094, XL 2107, sample 130), nine bins contribute seven complete samples. Semblance is 0.994986 and discontinuity is 0.005014. A complete sample requires a finite amplitude in every occupied bin. Missing centers, too few bins, insufficient complete samples and zero energy leave blanks. Dip, polarity changes and noise can produce high discontinuity. No dip correction is applied.

**Apply** processes the loaded grid in CPU tiles. Each tile reads a one-bin border. Only its interior contributes output, in original record order. The status bar counts positions including holes. **Pause** waits for the current tile, **Resume** continues and **Cancel processing** keeps the previous result. **QC → Result QC → Save QC JSON** includes tile dimensions, count, sample buffer, index, margin and output sizes.

The sample buffer is capped at 2 MiB unless nine complete traces require more. Allow additional memory for source data, indices, optional adjacent inlines (up to 16 MiB), temporary storage and full result layers. Preview gates support up to 65,536 samples. When a gate needs an adjacent source inline outside the loaded group, inspect the linked readout after Apply.

## 4.48.0 · Inspect three traces before processing a line

[Illustrated guide](docs/feature-log/4.48.0.pdf) · [Try Pelican Delta](https://amham2018.github.io/Seis3D/#delta)

Choose **Process → Attributes → 2D line semblance** or **2D discontinuity**. The first three curves share an amplitude scale. The fourth shows the result from 0 to 1. Click the plot, use the arrow keys or enter a sample to inspect the gate without moving the survey cursor. The preview uses original data and supports 2–65,536 samples per trace.

A complete sample has three finite amplitudes. At 75% minimum coverage, a seven-sample gate needs six complete samples. At trace tops and bottoms the percentage applies to the shorter gate. Line ends, missing neighbors, missing center samples, insufficient coverage and zero gate energy leave blanks. Discontinuity equals one minus semblance. Dip, noise and polarity changes can also increase it.

For a single line, confirm that records are ordered poststack traces at uniform spacing. For a regular volume, processing follows crossline order inside each inline. **Apply** starts a CPU worker. Use **Pause**, **Resume** or **Cancel processing** in the status bar. Progress counts grid positions including holes, or records on a single line. The output keeps file order. **QC → Result QC → Save QC JSON** records the batch plan.

The worker reuses a 2 MiB sample buffer or enough for three whole traces if larger. Budget separately for trace indices, source data, previous and pending results, scratch space and browser overhead. Pausing retains memory for this session. The 3D neighborhood methods still have their previous memory requirements.

## 4.47.0 · Analytic processing in batches

[Illustrated guide](docs/feature-log/4.47.0.pdf) · [Try Pelican Delta](https://amham2018.github.io/Seis3D/#delta)

Choose **Process → Attributes** and select Hilbert, Envelope, Instantaneous phase or Instantaneous frequency. The header gives the batch count, reusable input buffer size and full result size. The CPU worker receives up to 2 MiB of whole traces at a time, or one trace if it is larger. Pelican Delta uses 86 batches, up to 910 traces each.

After **Apply**, use the status bar to follow completed traces. **Pause** stops after the current batch. **Resume** continues in the same session. **Cancel processing** discards partial work and keeps the previous layer. Pause is unavailable during the last batch. **QC → Result QC → Save QC JSON** records buffer and output sizes under `parameters.batch`.

Allow memory for the original data, existing and pending results, processing workspace and browser overhead. Pausing keeps these allocations. Load a smaller region if necessary. Other processing methods retain their existing memory requirements.

## 4.46.0 · Analytic signal attributes

[Illustrated guide](docs/feature-log/4.46.0.pdf) · [Try Pelican Delta](https://amham2018.github.io/Seis3D/#delta)

Choose **Process → Attributes → Trace** and select Hilbert, Envelope, Instantaneous phase or Instantaneous frequency. Click the preview or use Left, Right, Home and End. View the full trace or inspect 64 or 128 samples around the cursor. The teal curves show positive and negative envelope before gain. The preview uses one original trace up to 65,536 samples. Apply processes all loaded traces in a CPU worker. Press **B** to compare the result with the original.

- Each finite run uses a separate FFT, zero padded to the next power of two. Filtering, optional mean removal and rotation act within the run. Short runs have coarse frequency resolution. Inspect edges for ringing.
- The envelope floor defaults to 1% of each run’s peak, including when loading older presets. Phase requires an envelope above the floor and above 10⁻¹⁰ times the peak absolute input. Dead or weak samples stay blank. Values wrap at ±180°.
- Frequency is the centered mean of two consecutive principal phase increments divided by 2π and the interval in seconds. It needs three valid samples and rejects steps within 10⁻⁷ radians of ±π. Check the interval on unlabelled time series. Negative values can occur with interfering arrivals. Keep gain and normalization off for phase and frequency.
- Use **Fixed attribute scale** in density sections and slice views for cyclic phase or signed frequency up to Nyquist. Gray marks missing values. **QC → Result QC** offers the keyed PNG and a JSON record including clip, scale, thresholds and coverage. The display range is independent of the processing clip.

## 4.45.0 · Pelican Delta

[Open Pelican Delta](https://amham2018.github.io/Seis3D/#delta) · [Illustrated guide](docs/feature-log/4.45.0.pdf) · [Open the compact Nordbank survey](https://amham2018.github.io/Seis3D/#nordbank)

Choose **File → Demo surveys → Open Pelican Delta**. The initial time slice crosses a sinuous channel at 520 ms. In **Survey explorer → Interpretation targets**, choose a feature and press **Go** to position the linked panes. Click a pane title for a larger section.

| Target | Inline | Crossline | Two-way time |
| --- | ---: | ---: | ---: |
| Channel bend | 1094 | 2107 | 520 ms |
| Growth fault | 1116 | 2107 | 1064 ms |
| Sand lens | 1132 | 2140 | 1204 ms |
| Deep rollover | 1076 | 2217 | 1852 ms |

This synthetic poststack grid spans 12 × 9 km at 37.5 m spacing. It has 241 inlines, 321 crosslines and 576 samples per trace at 4 ms from time zero. Trace values and headers alone require about 188 MiB. A worker builds the volume locally, including offline after the app has been cached. **Use Nordbank** cancels startup generation. The smaller survey opens by default below 1024 px or when the browser reports 2 GiB of device memory or less. **Use this choice at startup** saves a preference on this device. Explicit demo links override that preference. Use Nordbank to reproduce older examples.

### Model provenance and limits

[SeisModel Studio](https://amham2018.github.io/SeisModel-Studio/online.html) generated the seabed and first two package tops from **Delta with growth faults** (seed 17, structure 1.18, faults 1.25, 90 m water setting, 12 m vertical search step). Missing top depths were interpolated along each row, with nearest values at the ends, then rounded to metres. The worker stores these synthetic controls as compressed row differences. Interval velocities of 1500, 2200 and 3200 m/s set the time framework.

Seis3D adds seeded thin-bed reflectivity, fault displacement, a sand lens, channel fill, 34/26/19 Hz zero-phase Ricker pulses, noise and lateral smoothing. The four targets are starting points for interpretation. Coordinates are local and amplitudes are relative. This demonstration omits prestack acquisition, multiples, wave propagation and migration. There are no field traces or measured fluid properties.

## 4.44.0 · Survey review and processing toolbox

[Illustrated guide](docs/feature-log/4.44.0.pdf) · [Earlier releases](docs/feature-log/README.md)

Choose **View → Survey review** for a 3D grid. Click a reflector to locate it in the inline, crossline, horizontal slice and 3D intersection. Scroll a plane to advance its position or scroll the intersection to zoom. Drag in 3D to orbit, drag the divider to resize, or click a pane title to open that display separately. With focus on the display, press **F6** or **Shift+F6** to cycle the four layouts.

- **Display properties → Options** controls the primary section, split, startup view, camera, axes, grid, cursor and minimum trace spacing. Desktop windows at least 1050 × 620 open grids in review by default. Narrow canvases temporarily use stacked sections. Choose **Intersecting slices** under **Open volumes in** for the original startup view.
- **Display properties → Sections** switches between density, wiggle, overlay, black positive fill and two-color fill. Wiggle spacing determines the trace interval in the title. Wiggle-only picks use the nearest displayed trace. Density and overlay picks use the full grid. Fixed-scale structural attributes use density. **Window → Saved survey views** can recall a review layout and camera on matching original data.
- **Survey explorer → Toolbox** searches 20 existing processing entries. Select a star to pin a method locally. Try **gain control** and press **Enter** to edit RMS AGC, or search **discontinuity** to choose a line or volume method. Opening an editor leaves the survey unchanged.

Review uses the loaded grid and the current amplitude layer. Horizontal positions follow bin order. Verify physical geometry and timing before interpretation. The review panes use the CPU canvas renderer. For the separate GPU renderer choose **View → GPU volume** on supported systems.

## 4.43.0 · Compare saved gate maps

Choose **3D volume → RMS map → Trace gate → Compare → Choose reference NPZ**. Use a gate archive from **Export NPZ** with the same axis labels, native sampling, gate and processing. Comparing the same archive to its source gives zero differences. [Illustrated guide](docs/feature-log/4.43.0.pdf)

- The active and reference maps use a common amplitude range per attribute. The signed difference is active minus reference. Blue is negative and red is positive, with a symmetric scale around zero. Select an attribute row to change all three panels.
- Mean difference, RMS difference and maximum absolute difference use all bins with complete gates on both sides. The maps may be subsampled for display. Click a map or use its arrow keys to check exact values. **Largest |Δ|** takes you to the first maximum in grid order. **Open linked bin** returns to the active sections at the selected position.
- Gray indicates missing or incomplete data. **Next status change** visits bins where the status codes differ, including changes between missing and incomplete. A missing active trace cannot open in the sections.
- Alignment is by inline and crossline labels. Source trace order may differ. Verify survey identity, CRS, geographic registration and amplitude units separately. No resampling, coordinate conversion or automatic amplitude matching is performed.

Use uncompressed Seis3D gate NPZ files up to 48 MiB with all eight numeric arrays, C order and NPY v1 headers. Ordinary NumPy `savez` output retaining that layout is supported. Compressed, object and general survey archives are excluded.

### Reproduce the comparison in the guide

Export the synthetic demo at sample 126 with radius 12 as described below. This Python example deliberately changes the amplitude in two areas and removes two complete bins. Keep the original survey open and compare the resulting reference against it.

```python
import json
import numpy as np

with np.load("Seis3D-gate-114-138.npz", allow_pickle=False) as archive:
    maps = dict(archive)
meta = json.loads(maps["seis3d_gate_json"].tobytes())
y, x = np.indices(maps["status"].shape)
factor = (1 + .35*np.exp(-((y-35)**2+(x-65)**2)/400)
            - .24*np.exp(-((y-75)**2+(x-123)**2)/550))
for key in ("rms", "peak_abs", "mean_abs"):
    maps[key] *= factor
    maps[key][0, :2] = np.nan
maps["status"][0, :2] = [1, 2]
maps["source_trace"][0, 0] = 0
meta["counts"] = dict(complete=y.size-2, missing=1, incomplete=1)
maps["seis3d_gate_json"] = np.frombuffer(json.dumps(meta).encode(), dtype="u1")
np.savez("reference.npz", **maps)
```

## 4.42.0 · Export gate maps for Python

Choose **3D volume → RMS map**. Once the calculation finishes, open **Display properties → Trace gate → Export NPZ**. Check the three previews, source buffer, gate bounds and bin counts. **Download NPZ** writes one local file with the entire loaded grid, including holes. A trace table filter does not restrict this export. [Illustrated guide](docs/feature-log/4.42.0.pdf)

For the synthetic demo, select sample 126 with radius 12. The inclusive gate runs from samples 114 to 138 (456–552 ms).

```python
import json
import numpy as np

with np.load("Seis3D-gate-114-138.npz", allow_pickle=False) as maps:
    meta = json.loads(maps["seis3d_gate_json"].tobytes())
    valid = maps["status"] == 0
    rms = np.ma.array(maps["rms"], mask=~valid)
    print(meta["vertical"], rms.shape, rms.max())
    print(maps["inline"][0], maps["crossline"][0], maps["source_trace"][0, 0])
```

| NPZ member | Meaning |
| --- | --- |
| `rms`, `peak_abs`, `mean_abs` | Float32 maps in ascending inline row and crossline column order. Each uses the active primary buffer before display gain or polarity. |
| `inline`, `crossline` | Float64 label vectors for the loaded grid. Index-only inputs retain indices. Absent entire lines are not inferred. |
| `status` | UInt8 codes. 0 means complete, 1 means no loaded trace, 2 means one or more gate samples are nonfinite. Both invalid states have NaN map values. |
| `source_trace` | One-based source trace numbers stored as exact Float64 integers. Zero marks an absent trace. |
| `seis3d_gate_json` | UTF-8 JSON bytes, schema `seis3d.gate-maps.v1`. Includes original or processed attribution, available processing parameters, requested center and radius, actual zero-based inclusive indices, native sampling and bin counts. |

Use the archive as a set of maps in Python. Seis3D prevents opening the maps as seismic trace sections. The file omits source names, original samples, world coordinates and CRS. The native vertical unit is ms, m or sample index, independent of any display depth conversion. The grid limit is 1.5 million cells. Resolve header timing and length conflicts first.

## 4.41.0 · Compare gate attributes

Open **3D volume → RMS map**. Under **Display properties → Trace gate → Map**, switch among RMS, Peak |A| (largest absolute sample) and Mean |A| (average absolute sample). The linked map uses the same gate as the trace. All three maps share one pass over the original or active processed buffer. Each map has its own zero-to-maximum key. Read the numbers when comparing maps. Gray bins indicate absent traces or a nonfinite sample anywhere in the clipped gate. Single-trace statistics still use finite samples.

The CPU computes larger requests in batches. The sample slice stays visible until all three maps are ready. **Cancel map** stops the request. Changing the sample or radius replaces obsolete work. The inspector shows complete bins, elapsed time and any gaps. The maps use 12 bytes per grid cell plus overhead on grids up to 1.5 million cells. Larger grids show the sample slice. The grid locator always shows a sample slice. [Illustrated guide](docs/feature-log/4.41.0.pdf)

## 4.40.0 · Linked amplitude review

**3D volume → Slices, Block, Linked or Volume** switches the display directly. The grid locator follows the selected sample. Click a bin or use the arrow keys to move the intersection. The preview samples up to 480 × 320 cells in grid order. It is a navigation aid without geographic projection. The 3D orientation marker follows grid axes. Display properties now dock separately from 1180 CSS pixels in supported layouts.

**Section → Inspect** keeps the section open on a click. Pick mode and Shift-click retain priority. Click the waveform under **Trace gate** or focus it and use the arrow keys. Set a radius of 0–500 samples. The centered gate clips to the trace ends. RMS and absolute peak use finite samples before display gain and polarity, with the valid count shown. The auto-scaled waveform and measurements follow the primary survey's active original or processed buffer, independently of any comparison overlay.

**3D volume → RMS map** replaces the linked horizontal slice with the root mean square across that gate at each loaded bin. Select a map position to compare both vertical sections and its trace. The independent color key spans zero to the current maximum and rescales when the gate changes. Missing bins or any nonfinite gate sample appear gray. Toggle RMS map again to return to the sample slice. The grid locator always shows the sample slice.

Version 4.41 removes the previous limit of 24 million sample visits per gate. Mixed timing and variable lengths are excluded. Gate settings are session controls. The map does not replace survey samples or create an exportable attribute volume. [Illustrated guide](docs/feature-log/4.40.0.pdf)

## 4.39.0 · Selective horizon recovery

Open **Horizons → Horizon backup → Review file**. After verification, use **Choose layers** and check the names to recover. **Add selected** appends their picks, colors and visibility while preserving the current active layer and pick undo history. **Back to horizons** cancels. The separate **Replace all layers** action still replaces the interpretation and clears pick history.

Names in use are locked regardless of capitalization. The combined interpretation must fit 12 layers and 250,000 picks. Reopen the same survey and region before importing. [Illustrated guide](docs/feature-log/4.39.0.pdf)

## 4.38.0 · Portable horizon backup

Choose **Horizons → Exchange → Horizon backup → Save backup** to download a local JSON file. Keep the original files, mapping and region bounds. Reopen that selection and choose **Review file** to check loaded records and preview the layers. **Back to horizons** cancels. **Replace layers** replaces all layers, restores the active horizon and clears pick undo history. Save the current interpretation first.

The 8 MiB file limit and 250,000-pick limit apply to 12 layers combined. Backups include survey and horizon names, colors, visibility, trace and sample positions, region information and a fingerprint. They omit seismic amplitudes, processing and undo history. Treat these files as private. Verification covers loaded data only and cannot establish authorship. CSV exchange remains available. [Illustrated guide](docs/feature-log/4.38.0.pdf)

## 4.37.0 · Protect horizon picks when changing regions

With picks in any layer, **Survey scan → Open full-resolution region** and **First window** now show the current and requested locations before switching. **Stay here** or Escape keeps the current interpretation. **Export all CSV** includes hidden layers and leaves the decision open. Check the downloaded file before choosing **Discard and continue**.

For an indexed extract, trace numbers start at 1 inside the region. Reopen the same survey, mapping and bounds before **Horizons → Import CSV**. Keep a separate record of the bounds. The CSV contains picks, excluding layer visibility, undo history and processing. This prompt applies to picks, so save other work separately. [Illustrated guide](docs/feature-log/4.37.0.pdf)

## 4.36.0 · Recall an indexed survey region

Save a view of a full-resolution indexed region under **Window → Saved survey views**. The slot records the first and last inline and crossline in storage order, grid dimensions and file size. After reopening the original, choose **Survey scan → Index whole file → Saved bounds**. Select the view and check the four limits and trace count. Escape cancels before loading. **Open full-resolution region** resets the current workspace, so export edits first.

Matching names, file sizes, grid dimensions and usable endpoints only suggest a region. Use **Window → Saved survey views → Restore** to verify the loaded data. Earlier slots still restore manually. Save them again from an indexed region to enable recall. [Illustrated guide](docs/feature-log/4.36.0.pdf)

## 4.35.0 · Saved survey views

Select a populated bin on a raw 3D grid. In **Section**, choose an inline or crossline in Density style, or a horizontal slice. Open **Window → Saved survey views…**, select an empty row and press **Save view**. The three slots are shared with existing 3D views. **Replace view** overwrites the selected slot.

After reload, use **Open survey…** to reopen the same files and region, then select the row and press **Restore**. The app checks the loaded records before returning to the saved position, palette, gain, polarity, clip, zoom and pan. Pan uses screen pixels. The check cannot detect changes outside the loaded region. Processing, comparison blends and interpretation edits are excluded.

Slots store filenames, settings, location and a data fingerprint in this browser. They grant no file access. Clear slots on shared devices. [Illustrated guide](docs/feature-log/4.35.0.pdf)

## 4.34.0 · Portable processing presets

In **Process → Attributes → Local presets**, choose **Back up all**. Keep the resulting Seis3D-presets.json file locally. It contains preset names, methods, sampling and parameters. Survey filenames and samples are excluded. Review names for confidential information before moving the file. [Illustrated workflow](docs/feature-log/4.34.0.pdf)

On the destination workstation choose **Import JSON**, review incoming settings and uncheck unwanted rows. **Import selected** adds entries to browser storage. Matching names ignore case and keep the local version. Cancel leaves storage untouched. A backup must use the Seis3D v1 preset schema, contain 1–32 uniquely named entries and fit within 64 KiB. The destination holds up to 32 presets. A different sampling interval is flagged for review. **Load** checks compatibility with the current survey. **Apply** runs processing separately.

## 4.33.0 · Named local processing presets

Choose **Process → Attributes** or **Process → RMS AGC**. Set the parameters, expand **Local presets**, enter a unique name and choose **Save as new**. Select an entry to inspect its method, sampling and key settings. Choose **Load** to populate the editor, review all parameters and choose **Apply** to process the loaded window. [Illustrated workflow](docs/feature-log/4.33.0.pdf)

All 20 outputs support presets. Keep up to 32 names of 48 characters in this browser profile. Use nonsensitive names. Presets store the effective settings and sampling, without survey samples or source filenames. They use the applied gate radius, so a rounded physical span reopens at its effective value. Manual sampling interval overrides cannot be saved. Loading requires matching vertical units and spacing, compatible method geometry and applicable inline margin settings. Sample-index spacing alone cannot establish physical equivalence. Verify bin spacing and line order again before applying. Deleting requires a second click. Clearing site storage removes presets.

## 4.32.0 · Processing method browser

Open **Process → Attributes**. Press **Ctrl+F** in the editing area and type a method, group or keyword such as *automatic gain*. Press **Enter** in the search field to select the first match. Use **↑ / ↓** to focus matches, **Home / End** to jump within the list and **Enter** on a method to select it. **Esc** clears a nonempty search when focus is in the search field or list. Selecting a method leaves the survey unchanged until **Apply**. [Illustrated examples](docs/feature-log/4.32.0.pdf)

The browser groups all 20 outputs. The method list and editor scroll independently so actions remain accessible. Some parameters are shared across methods. Check their values before applying. At viewport widths of 820 CSS pixels or less, use the **Output** dropdown instead of the sidebar. Search and pending edits last only for the open dialog.

## 4.31.0 · PNG export preview

Choose **File → Export display as PNG** or **PNG** in the viewport toolbar. Review the layout, pixel dimensions and estimated memory before saving. **Current pixels** uses the current canvas resolution. The 1× to 4× options redraw relative to the viewport size in CSS pixels. Higher settings scale lines and text within the existing raster and GPU sampling limits. [Illustrated examples](docs/feature-log/4.31.0.pdf)

For eligible structural density or slice views, check **Include structural color key** to append the legend at the selected resolution. The size estimate includes the key. **Save PNG** is disabled above 32 million pixels. The preview uses screen detail. The memory estimate covers one uncompressed RGBA buffer only. Rendering and encoding require additional memory, and compressed file sizes vary. **Result QC → Save keyed PNG** still saves directly.

## 4.30.0 · Structural PNG with color key

With layer B visible, choose **Result QC → Save keyed PNG** after calculating semblance or discontinuity. The image includes the visible raster and a footer showing the attribute, view, scale limits and missing-data treatment. **Save QC JSON** adds a `display` record for the same eligible view. Its range, ordered colors, gain, reversal and gap treatment describe the base raster. The processing threshold and counts above clip remain independent of display gain. [Illustrated examples](docs/feature-log/4.30.0.pdf)

Use pure density sections, cube faces, intersecting or linked slices. Reference mixtures, ray casting, wiggles and the original layer have no structural key. Overlays can obscure the underlying values. The display record describes the scale when the dialog opens and does not include camera or overlay settings. The keyed download uses the viewport resolution and requires at least 320 CSS pixels of width and at most 32 million output pixels. The ordinary PNG command remains unchanged.

## 4.29.0 · Inspect 3D attribute boundaries

Open a windowed C-order NPY cube with its signed axis sidecar. Choose **View complete inlines in 3D**, move to the first or last inline of a group and open **Process → Attributes → 3D semblance** or **3D discontinuity**. Toggle **Include adjacent source inlines**. The preview marks adjoining rows with their inline and source trace numbers. Excluded rows and true survey edges are labeled separately. [Illustrated example](docs/feature-log/4.29.0.pdf)

After **Apply**, inspect the cursor in **3D volume**. Aperture bins include adjoining traces. Complete samples count only positions where every contributing trace is finite. **Result QC → Save QC JSON** records available and used adjacent inline numbers under `parameters.adjacentInlines` and `parameters.usedInlines` for these group operations and inline slope. The preview shows geometry only. Adjacent samples are read during processing, subject to the 16 MiB decoded margin limit. Output stays within the current group.

## 4.28.0 · Fixed structural attribute colors

Choose **Process → 2D discontinuity** or **3D discontinuity**, then **Apply**. Semblance and discontinuity now share a fixed 0–1 color scale in density sections, intersecting slices, cube faces and linked sections. Purple marks zero, yellow marks one and gray marks unavailable values. In linked sections the waveform uses the same numeric range. High semblance means similar waveforms. High discontinuity means the opposite. [Illustrated example](docs/feature-log/4.28.0.pdf)

Clear **Fixed attribute scale** to use the amplitude controls for this session. Press **B** to compare with the original. The fixed scale leaves sample values and export data unchanged. Wiggle styles, reference mixes, maps, trace plots and GPU ray casting keep their own displays. The key describes the underlying raster before overlays. In downsampled cells the largest magnitude finite sample wins, so a gray cell means no finite value was available in that cell.

## 4.27.0 · 2D discontinuity

Choose **Process → 2D discontinuity** for a uniformly spaced poststack line or a regular volume. Verify file order for a single line. Each inline of a volume runs independently in crossline order. Set the radius and minimum percentage of complete samples, then **Apply**. Press **B** to compare with the input. [Illustrated example](docs/feature-log/4.27.0.pdf)

Values range from zero to one and equal one minus three-trace semblance. Identical nonzero waveforms give zero. High values can reflect changes in dip, amplitude, noise or polarity. They do not establish a fault. Only sample positions finite on all three traces contribute. The percentage applies to the clipped gate at trace ends. Missing centers, incomplete neighborhoods, inadequate coverage and zero-energy gates stay blank. No dip correction is applied.

## 4.26.0 · Fortran-order NumPy surveys

Use **Open file** to read a samples-last line or cube saved with NumPy in Fortran order, including an NPY member inside NPZ. For a standalone NPY, select its optional .npy.json axis file at the same time. Check **Survey → Survey info** for storage order and byte order. The JSON report records the input order under `encoding.arrayOrder`.

Storage order changes how samples are packed on disk. The axis meanings stay the same. Fortran-order surveys must fit one load, at most 300,000 traces and at most 192,000,000 bytes counting 260 bytes per trace plus four per sample. Use C-order NPY for larger surveys and regional reads. Paired export writes C-order float32 with axis metadata. [Illustrated example](docs/feature-log/4.26.0.pdf)

## 4.25.0 · Spectral attributes by frequency

Choose **Process → Attributes → Spectral amplitude** or **Spectral phase**. Enter a target in Hz to keep that target when changing the window radius. Editing the bin directly or picking a bar switches to a fixed bin. Use the arrow keys, Home or End on the chart to step through the available frequencies. [Illustrated workflow](docs/feature-log/4.25.0.pdf)

The preview uses original samples at the survey cursor. Bars show amplitude relative to the strongest interior Hann bin. The readout gives the selected amplitude and center-referenced cosine phase. Apply computes the chosen attribute across the loaded line or volume. **Result QC → Save QC JSON** includes requestedHz, hz (applied), bin and binSpacingHz.

Bins are spaced by 500 divided by the radius in samples and interval in milliseconds. Targets snap to the nearest bin, with ties rounded upward. DC and Nyquist are excluded. Nearby energy may leak into a bin. Missing or incomplete windows stay blank and weak phase is masked. Time data with a known uniform interval is required.

## 4.24.0 · Trace filter preview

Open **Process → Processing → Trace filters**. With Amplitude selected, the input and processed trace share a one-sided FFT display in dB relative to the larger peak, floored at −60 dB. Shading marks the stop bands. The preview compares the original trace with the proposed output, including processing gain. Click the spectrum to select a bin. Use the left and right arrows to step through bins or Home and End for DC and Nyquist. The numerical readout extends below the plot floor. Apply processes the loaded window. [Illustrated workflow](docs/feature-log/4.24.0.pdf)

Low and high cuts define the full-gain passband edges. A positive transition width in Hz applies a half cosine outside each enabled edge, reaching zero one width away. Zero width retains the abrupt cutoff. Zero disables the corresponding cutoff or notch center. The notch rejects bins strictly inside half its width on each side. Check the sampling interval, Nyquist limit and FFT bin spacing before applying. An interval entered for indexed data is a processing parameter. It leaves survey metadata unchanged.

Filtering uses a CPU worker and pads each trace to the next power of two. Missing samples are zero-filled for the FFT and masked again on output. Gaps, finite trace boundaries and sharp cuts may cause ringing. Spectra of the cropped output can show leakage. The preview supports 2–65,536 samples. The processing QC record includes transition width in Hz and processing interval in ms.

## 4.23.0 · Centered time and depth gates

Open **Signal analysis → RMS AGC**. Enter the span between the first and last sample centers in milliseconds or metres, or set a whole radius in samples. A centered gate of radius r includes 2r + 1 samples and spans 2r sampling intervals. The nearest radius wins, with ties rounded upward. At 4 ms sampling, requesting 100 ms selects radius 13, spanning 104 ms across 27 samples. A zero radius normalizes a single sample. Indexed arrays without spacing use sample controls only.

Click the AGC preview or focus it and use the arrow keys, Home or End. The band shows the gate at the selected sample. The readout shows valid sample coverage and the output value. The two waveforms scale independently. This cursor stays separate from the main survey position. Apply still processes the entire loaded window.

The span editor also covers window RMS, mean absolute amplitude, energy, standard deviation, 2D and 3D semblance and 3D discontinuity. Gates shorten at trace ends. **Result QC → Save QC JSON** includes the requested and applied spans, sample spacing, nominal sample count and maximum available count. Spectral windows, slope searches and the AGC option under Trace filters retain their own controls. [Illustrated workflow](docs/feature-log/4.23.0.pdf)

## 4.22.0 · Adaptive command bar

Resize the window or change text size under **Setup → Interface**. Commands that no longer fit move to **More** at the end of the toolbar or the three dots at the foot of the vertical rail. The menu retains command icons, group separators and availability. Focus **More**, press ↓ to open, use arrow keys and Enter to choose, or Esc to return. Ctrl+K still searches the complete menu set. [Illustrated workflow](docs/feature-log/4.22.0.pdf)

The command order is fixed. The available space depends on font metrics, window size and layout. Compact and icon-only layouts use tooltips and accessible command names.

## 4.21.0 · Named desktop layouts

Choose **Window → Desktop layouts** or press **Ctrl+Shift+,**. Enter a name and choose **Save current layout**. Up to 12 profiles are stored in this browser. Select a profile to compare the current layout, theme, fonts, density, toolbar, table style and pane positions. Use ↑ or ↓ in the list and press Enter to apply. Applying a profile sets the startup appearance. Later changes to settings leave the named snapshot intact. Replacement and deletion require a second click.

Use generic names because labels persist locally. Profiles exclude survey identifiers, data, processing results, palettes and cursor positions. Use separate survey bookmarks for seismic positions. Narrow windows and the ribbon layout place properties inside the explorer. Clearing site storage removes saved layouts. [Illustrated workflow](docs/feature-log/4.21.0.pdf)

## 4.20.0 · Result QC

Apply a workbench method and open **QC → Result QC** or **Survey explorer → Result QC**. The inspector always measures the retained B layer, even when A is displayed. Closing the window stops the scan. [Illustrated workflow](docs/feature-log/4.20.0.pdf)

**Save QC JSON** records the method, parameters, actual engine, loaded extent, original result clip and statistics. Keep it alongside the original input. It excludes file names and sample arrays but includes survey line ranges and source trace numbers. Review before sharing. This record does not identify a unique input or replay a project.

Statistics use all finite output samples in the loaded window before display adjustments. Standard deviation uses the population denominator. Above clip counts absolute values strictly greater than the threshold set when processing finished. Histogram bins have equal width from minimum through maximum, with the maximum in the last bin. Constant output occupies bin zero. Without finite values, moments are null. Empty traces contain no finite samples. Blank counts alone cannot distinguish input gaps from masks.

## 4.19.0 · Signal analysis workbench

Open **Survey explorer → Signal analysis** or **Process**. Right-click the volume or section for RMS AGC and the attribute editor. Compare the result with the input using **A · Original**, **B · Result** or the B key. Each operation starts with original data and covers the whole loaded window, independent of display filters. Export uses the active layer. [Illustrated walkthrough](docs/feature-log/4.19.0.pdf)

- **RMS AGC** divides a finite center by the local RMS in a centered sample gate. The denominator has a floor of full-trace RMS divided by the limit (default 12×, zero disables). Silent gates output zero. The preview scales each waveform independently and supports up to 262,144 samples. Traditional AGC in Trace filters also uses the stable window calculation, without a cap. AGC changes relative amplitudes. Keep original samples for quantitative amplitude work.
- **2D line semblance** uses three consecutive traces along each loaded inline. For a single line confirm uniformly spaced, ordered poststack records before processing in file order. End traces and incomplete three-bin neighborhoods stay blank. Do not combine unrelated lines or gathers.
- **3D discontinuity** is one minus semblance on a regular 3 × 3 neighborhood. Inspect the loaded source trace numbers at the cursor. Optional adjacent source inlines for eligible windowed grids are outside the table. Both spatial methods divide summed squared trace sums by the number of occupied traces times summed squared amplitudes, over complete samples. Blank centers, insufficient coverage and zero energy yield no value. Dip, noise and polarity changes can all affect the result.

These three operations use a CPU worker. Gates shorten at trace ends. They require uniform sampling and trace length.

## 4.18.0 · Track inline slope across groups

Open a large 3D NPY with matching axes JSON and choose **Survey explorer → View complete inlines in 3D**. Under **Process → Attributes → Inline slope**, leave **Include adjacent source inlines** selected. At an internal group edge the worker uses a neighboring source row to complete the three-trace correlation. In **3D volume → Intersecting slices**, the inspector identifies the adjacent inline. [Illustrated walkthrough](docs/feature-log/4.18.0.pdf)

Positive slope means increasing sample index toward increasing inline labels. Units are samples per bin. True survey ends, ambiguous correlations, gaps and peaks at the search limit stay blank. Output covers the current group only. Clear the checkbox for group-only processing. The additional decoded samples are limited to 16 MiB. This option requires the attached original NPY and leaves crossline slope unchanged.
## 4.17.0 · Use neighboring inlines for 3D semblance

Open a large annotated NPY and choose **Survey explorer → View complete inlines in 3D**. Under **Process → Attributes → 3D semblance**, leave **Include adjacent source inlines** checked. The worker reads one additional inline on each available side so an internal group boundary has the same neighborhood as the original survey. In intersecting slices, **Outside group** counts the additional bins used at the cursor. The displayed and exported result covers the current group. [Illustrated walkthrough](docs/feature-log/4.17.0.pdf)

Clear the checkbox to reproduce group-only processing. When the additional Float32 samples exceed 16 MiB, the control is disabled and only the current group is processed. Real survey edges remain truncated. This option requires attached source data and regular complete NPY inline groups. It does not extend indexed regions or other attributes.
## 4.16.0 · Check time and depth coverage in 3D semblance

In **Process → Attributes → 3D semblance**, set **Minimum complete (%)** from 0 to 100. A sample position counts only if every occupied bin in the loaded 3 × 3 neighborhood has a finite value there. For radius 2, two complete positions out of five pass at 40% and fail at 41%. Trace ends use the shorter available gate. Zero preserves the existing rule requiring at least one complete position. [Illustrated walkthrough](docs/feature-log/4.16.0.pdf)

Inspect **3D volume → Intersecting slices** for the complete and required sample counts. If a result is blank, the inspector identifies the first applicable cause among insufficient bins, missing center, sample gaps and zero energy. A missing bin reduces the spatial count. A loaded trace with all samples missing still counts as occupied and prevents complete samples. The CPU calculation uses the loaded region only, without dip correction.
## 4.15.0 · Check spatial coverage for 3D semblance

In **Process → Attributes → 3D semblance**, set **Minimum bins** from 2 to 9. The default of 2 preserves the existing calculation. Choose 9 to mask neighborhoods at survey edges, beside missing traces and along loaded region boundaries. In **3D volume → Intersecting slices**, select a bin to compare the loaded bin count with the chosen minimum. [Illustrated walkthrough](docs/feature-log/4.15.0.pdf)

Each 3 × 3 neighborhood includes the center. Only occupied bins in the loaded regular grid count. Each contributing sample position must be finite in every occupied bin. Missing centers, zero energy and insufficient coverage give blank results. A finite zero counts as data. This CPU calculation uses no dip correction or traces outside the loaded region. The bin count measures spatial coverage, not the number of usable samples in the vertical gate.
## 4.14.0 · Minimum valid samples for moving RMS

In **Process → Attributes → Window RMS**, set **Minimum valid (%)** to a whole percentage from 0 to 100. Radius 2 and 80% require four finite samples out of five. A gate clipped to three samples at the trace end requires all three. Invalid centers and underfilled gates stay blank. RMS divides the energy by the number of finite samples. Zero amplitude counts as valid. The default of 0 preserves the original behavior. [Illustrated walkthrough](docs/feature-log/4.14.0.pdf)

The threshold applies to the interactive CPU and experimental WebGPU paths and to **Export original file RMS**. The companion JSON records `minValidPercent`. The export gate uses original trace limits even when you crop the output. WebGPU falls back to CPU for nonzero finite magnitudes outside 1e−16 to 1e16 or radii over 64. Input and output are Float32.
## 4.13.0 · Protect horizon picks during window navigation

With picks in a trace window or complete inline group, use **Survey explorer → Previous**, **Next**, **Go** or switch between trace and inline views. Before a reload the viewer lists every populated horizon, including hidden layers. **Stay here** or Escape keeps the current interpretation. **Export all CSV** requests a local download and leaves the decision open. Verify the file before choosing **Discard and continue**. [Illustrated walkthrough](docs/feature-log/4.13.0.pdf)

To restore, load the same survey and source trace range, then choose **Horizons → Import CSV**. Verify geometry and sample spacing. CSV contains picks, not layer visibility, empty layers, processing or undo history. This warning applies only to Survey explorer window changes with picks. Save separately before opening another file, changing regions or closing the app.
## 4.12.0 · Follow a crossline across inline groups

Open a large 3D NPY with its matching axes JSON. Choose **Survey explorer → View complete inlines in 3D**. Set **Crossline** and **Time** or **Depth** in Display properties. In Survey explorer, enter an exact survey inline and press **Go** or Enter. The viewer loads the appropriate group and keeps the crossline and sample. Off-grid requests leave the selection unchanged. [Illustrated walkthrough](docs/feature-log/4.12.0.pdf)

**Next** selects the first inline of the next group in file order. **Previous** selects the last inline of the preceding group. This works with descending labels. Save edits first. Switching groups reloads the original samples and resets local processing and interpretation. Returning to trace mode ends cursor tracking.

## 4.11.0 · Inspect complete inlines in a large NumPy survey

Open a windowed three-dimensional NPY with its matching axes JSON. In **Survey explorer**, choose **View complete inlines in 3D**. The group contains the first trace of the current window. Use **Previous** and **Next** to step through disjoint groups in file order. The explorer shows the source trace range and signed line extents. **Return to trace window** starts at the first trace of the group. [Illustrated walkthrough](docs/feature-log/4.11.0.pdf)

The control requires at least two crosslines and enough memory for at least two complete inlines per group. Save work before changing windows. Each change reloads the source and resets local processing and interpretation. The displayed volume covers only the current subset. Use Survey QC for file-wide checks.

## 4.10.0 · Reopen moving RMS with survey axes

In **Process → Attributes → Window RMS → Export original file RMS**, select **Preserve survey grid and vertical axis** for an eligible windowed source. Write a new NPY, then choose **Save axes JSON**. Keep the pair together, e.g. `result.npy` and `result.npy.json`. Select both in **Open file**. Signed line increments are retained and time or depth starts at the first exported sample. [Illustrated walkthrough](docs/feature-log/4.10.0.pdf)

Use an NPY with Seis3D axes or a regular stacked SEG-Y or mapped SU file with consistent timing. For header data, confirm stacking in Survey QC unless identified by stack sorting code 4. Crosslines must vary fastest with at least two per row. Nonzero offsets, gaps within the inferred grid, irregular rows and timing changes stop grid export. Check the header mapping and increments against survey records. Uniform subsampling cannot be distinguished from a coarser grid. No CRS, XY coordinates or original trace headers are copied. Flat trace order remains the default.

## 4.9.0 · Moving RMS across the original file

For a windowed fixed-record survey with the original file attached, open **Process → Attributes → Window RMS**. Set the radius and choose **Export original file RMS**. Enter zero-based first and last output samples, both inclusive. Choose a new empty NPY file. Save the optional JSON separately to record the source filename, size, range, radius and row mapping. [Illustrated walkthrough](docs/feature-log/4.9.0.pdf)

- Each row corresponds to source trace number (row index + 1). Each column corresponds to source sample (first sample + column index). The two-dimensional Float32 array omits physical axes, headers, edits, filters and display processing. The JSON is a provenance record, separate from the NumPy axes format. Keep the original file.
- CPU computation uses whole traces, including samples outside the output range. Windows truncate at trace ends, skip nonfinite values and preserve missing centers. This export runs independently of the interactive WebGPU choice.
- The decoder waits for each write before sending another block. Blocks cover up to 8,192 traces and 262,144 decoded samples. File writing requires a secure context and a browser with a local save picker. Without the picker, downloads buffer at most 32 MiB of output. Cancel before finalization to discard pending writes. A new empty file may remain.
- The control is available for windowed inputs up to 262,144 samples per trace and radii up to 65,535 below the trace length. Synthetic checks cover fixed SEG-Y, SU and C-order NPY. Variable records, inconsistent trace lengths and detached regions are outside this workflow. Check free disk space before writing. The browser may need temporary storage for the entire output.

## 4.8.0 · Optional WebGPU window RMS

Choose **Process → Attributes → Window RMS**. Leave **CPU · Reference** selected for normal work. To try the compute path, choose **WebGPU · Experimental** and **Apply**. An 8-sample radius uses up to 17 samples per gate. Read the engine in Survey explorer and the completion status at the bottom. **Cancel processing** stops the current worker and retains the previous result. **B** compares the completed attribute with the original samples. [Illustrated guide](docs/feature-log/4.8.0.pdf)

The worker processes whole traces in tiles of up to 262,144 samples. Three reusable GPU buffers hold at most 3 MiB of sample data. The worker still needs a full input copy and a full output volume in host memory. WebGPU requires a secure context and a supported adapter. Missing or failed devices, radii above 64, traces over 262,144 samples, and finite nonzero magnitudes outside 1e−16 to 1e16 trigger a complete CPU retry. The shader omits nonfinite samples, retains missing centers as NaN and shortens windows at trace ends.

Each tile includes 17 CPU spot checks with a relative tolerance of 1e−5 and matching missing values. The automated software-adapter comparison uses 1e−5 relative plus 1e−6 absolute tolerance. Spot checks cannot rule out every hardware-specific discrepancy. A software fallback adapter is labeled WebGPU software. Other adapters are labeled hardware unverified. Physical GPU performance, device loss under load and field-scale reliability still need validation. Software WebGPU can take longer than the CPU.

## 4.7.0 · Four desktop workspaces

Open **Setup → Interface → Workspace layout**. Preview a layout and adjust its suggested theme, text size, control spacing or toolbar labels. **Save settings** keeps the choices locally. Escape discards the preview. Switching workspaces preserves the current survey, slice and amplitude palette. [Illustrated workflow guide](docs/feature-log/4.7.0.pdf)

| Workspace | Command arrangement | Display controls |
| --- | --- | --- |
| Combined (default) | Grouped by task | Survey explorer and display inspector |
| A · Interpretation | Compact horizontal bar | Two panes with more vertical canvas space |
| B · Focus | Vertical icon rail | Explorer initially hidden on wide screens. Press F9 to toggle it. |
| C · Engineering ribbon | Larger icons over labels | Horizontal slice strip and left-side properties |

At widths below 1180 CSS pixels, the explorer holds display properties. Use F9 on desktop to reopen it. Phones use a horizontal command bar. Labels can collapse or scroll on narrow screens. **Find command** (Ctrl+K or Command+K) searches the menus. Type `process attr` and press Enter to open Generate attributes. Enter activates the first enabled match.

## 4.6.0 · Reflector slopes

Choose **Process → Attributes → Inline slope** or **Crossline slope** on a verified regular poststack grid. Use a radius of 8 samples and a search limit of ±4 to start. **Apply** uses the original loaded volume. Press **B** to compare. [Illustrated steps](docs/feature-log/4.6.0.pdf).

Positive values mean a reflector arrives at a larger sample index as the chosen line number increases. A slope of +0.5 samples/bin at 4 ms sampling means +2 ms per adjacent bin. The result is an apparent slope along one grid axis. Converting it to geological dip needs physical spacing and a depth model.

The CPU worker evaluates integer shifts from −L to +L on both sides of the center trace. At shift h it compares the center window with the preceding bin at −h and the following bin at +h, using the lower of the two Pearson correlations. It refines the best peak by fitting a parabola through three scores. It requires a peak of at least 0.65, a resolved curvature, and no competing score within 0.01 more than one lag away. Search-boundary peaks are rejected. Constant windows, gaps in the search aperture, missing neighbors and the first and last radius + L samples are blank. NaN denotes an unavailable estimate.

Choose a radius of 3–64 samples and L of 2–12. Work is capped at 300 million sample-lag pairs. Computation uses 256-sample tiles with halos and a full in-memory result. Confirm line spacing, acquisition type and the event on both sides before interpreting. Skipped entire lines can change the inferred bin spacing. Faults, noise and repeated wavelets can produce false matches. Synthetic validation only.

## 4.5.0 · Desktop panes and installed window layout

On displays at least 1180 CSS pixels wide, **Window → Hide display properties** (F8) and **Hide survey explorer** (F9) control opposite panes. Drag a pane edge or focus it and use the arrow keys. Double-click the right divider to restore its width. The left divider resets both panes. **Window → Reset pane layout** restores both panes. Pane settings stay in the browser profile. Narrower windows keep display controls with the survey explorer.

Open **App** to check installation and offline readiness. Installed browsers supporting Window Controls Overlay can show the active survey beside the application name in a draggable title bar. The regular standalone window remains available on other hosts. [Illustrated desktop guide](docs/feature-log/4.5.0.pdf) includes simulated title-bar examples. Native Windows controls and display scaling await device validation.

## 4.4.0 · Browser import guide

Choose **Open file** and select a trusted local file. Pick the dataset, verify the dimension order and set vertical units before choosing **Load array**. Use **Index only** when the sampling is unknown. Time in seconds converts to milliseconds. Well logs open in **Well log** where you can choose a curve and click for the nearest row. [See all 12 examples](docs/feature-log/4.4.0.pdf).

The HTML workstation uses JavaScript and bundled WebAssembly. No Python installation or upload is required. Wait for the offline check to complete before disconnecting.

| New read-only profile | Supported input and boundaries |
| --- | --- |
| OpenVDS | Local single-page HueDataStore, Dimensions_012LOD0, channel 0, direct uncompressed R32, one component, zero margins. Sample (ms or m), crossline, inline order. Browser excludes cloud and compressed bricks. Local SDK conversion tested with uncompressed and ZIP volumes using OpenVDS 3.4.9. |
| OpendTect CBVS | Experimental little-endian regular v2 Float32 grid with one unscaled component and one trace per bin. No positional auxiliaries. Supply vertical units. |
| SEG SPS 2.1 | Read-only S/R/X review against complete metric acquisition SEG-Y. Single-component spreads up to 50,000 channels. JSON report only. No reprojection or SPS writer. |
| SEG-D | Experimental 8036, 8038, 8058 and 8080 records (up to 256), Sercel-style extended counts, fixed lengths, one scan, no skew, auxiliary traces or trailers. Raw file order with relative zero start. |
| HDF5 | Supported real numeric arrays with available HDF5 filters. Verify fill values and scaling. |
| NetCDF | Classic CDF-1/2 fixed short, int, float and double variables. NetCDF-4 via raw HDF5 arrays only. |
| MATLAB | Level 5 real numeric arrays including compressed data, or 7.3 numeric HDF5 storage with reversed dimensions. |
| Zarr | ZIP a complete v2 store. C order with raw, gzip, zlib or supported Blosc compression. No missing chunks or extra filters. |
| MDIO | Legacy Zarr v2 ZIP array layout such as data/chunked_012. No live masks, headers or MDIO v1. |
| RESQML | Select EPC and matching HDF5 together. ContinuousProperty XML paths filter the candidate arrays. No UUID validation or topology reconstruction. |
| LAS | Unwrapped ASCII curves with null gaps. |
| DLIS | Limited RP66 v1 whole unencrypted segments, one scalar numeric frame layout. Indexed by frame number. |

These new readers load whole files into memory. Limits are 128 MiB per input, 256 catalog entries, 300,000 traces and 16 million samples per array, or two million log values. Arrays use trace × sample or inline × crossline × sample order. Float32 conversion can round values. Acquisition headers, world coordinates and external masks are omitted. Confirm physical axes against the source before interpretation.

Validation covers synthetic examples including SDK-generated OpenVDS. CBVS, MDIO and RESQML tests cover specific synthetic layouts only. Native OpenWorks, SeisWorks and RESCUE remain pending documented access and reference files. For seismic traces, use a verified SEG-Y export where available.

## 4.3.0 · Workstation interface and parameter windows

Open **Setup → Interface** in the top bar or use **Ctrl+,** (Command+, where available). Preview the theme, interface font, 12–16 px text, numeric font, control spacing, table bands and command bar labels. **Save settings** stores these choices in the current browser profile. Escape, Cancel or leaving the page discards the preview. **Restore defaults** previews the default appearance. Save to keep it. The **App** button opens installation and offline checks.

Drag a desktop title bar to move a window. Double-click the title bar or use its square button to maximize and restore. The title and validation messages stay in view as long forms scroll. Check **Process → Processing**, **Survey → Filter & sort**, **QC → Sample gate and planned grid** and the SEG-Y header preview for grouped parameters and units.

Fonts fall back to locally available faces. The text controls apply to the workstation interface. Plot labels and exported graphics retain their renderer settings. Seismic and map palettes are separate. Dragging is available above 600 px viewport width.

[Illustrated workstation guide](docs/feature-log/4.3.0.pdf)

## 4.2.0 · Spectral phase

In **Process → Attributes → Spectral phase · Hann (°)** use radius 25 and frequency bin 5 on the demo. Apply computes 25 Hz cosine phase at each window center. Press **B** for the original amplitude. [Illustrated phase guide](docs/feature-log/4.2.0.pdf)

For sample offsets from −r through +r, multiply the Hann-weighted trace by exp(−iπ × bin × offset / r) and take the argument of the sum in degrees. A cosine crest has phase 0°. The display starts at ±180°. Treat angles across this wrap as adjacent. The Polar palette has different colors at the two endpoints, so wrap transitions can resemble discontinuities.

The same window and timing constraints as spectral amplitude apply. Missing or incomplete windows stay blank. To suppress cancellation residuals, coefficients at or below 0.1% of the Hann-weighted sum of absolute samples also stay blank. This relative cutoff does not establish signal quality. Check amplitude and use NPY to retain missing values.

## 4.1.0 · Spectral amplitude

Open **Process → Attributes → Spectral amplitude · Hann**. On the synthetic survey choose radius 25 and bin 6 for 30 Hz. Apply computes the loaded window from the original traces. Press **B** to compare with the input. [Illustrated guide](docs/feature-log/4.1.0.pdf)

For radius r, the symmetric Hann spans 2r + 1 samples. Bin k measures k × 500 / (r × interval in ms) Hz. The magnitude of the windowed Fourier coefficient is scaled by twice the reciprocal window sum to recover peak amplitude for an isolated bin-centred sinusoid. Adjacent energy and DC can contribute. No mean subtraction is applied. Use uniform time data and bins 1 through r − 1. The radius is limited to 512 samples and the CPU worker accepts up to 1.5 billion sample contributions per job.

A complete finite window is required, including the endpoints. Export NPY to retain missing values or choose a fully finite interval for SEG-Y. On the demo with radius 25, samples 25 through 294 are valid.

## 4.0.0 · Whole-file sample gate QC

Open a windowed fixed-record survey and choose **QC → Sample gate and planned grid**. Enter the first and last sample (zero-based, inclusive) and optional decimal RMS limits. Choose **Scan gate across file** to check the original records in file order. Edits, filters and the planned grid are excluded. **Measure selection** checks selected traces. **Scan entire file** still checks the full sample range without gate limits.

The file RMS pools all finite gate samples. The summary separates empty gates from zero RMS and lists up to ten exception IDs. Values equal to either limit pass. Choose **All trace RMS CSV** for one row per source trace, numbered from one. Cancelling a scan preserves the selection and discards partial results.

The scan uses the fixed-record reader for windowed SEG-Y, SU and native NPY sources. Check timing alignment before interpreting sample indices as times. The limit is three million traces. Allow 12 bytes per trace for results plus reader, display and CSV storage. The large reference test covers synthetic SEG-Y.

[Illustrated gate QC guide](docs/feature-log/4.0.0.pdf)

## 3.5.0 · Regional access and cancellation

In **Survey → Survey scan**, confirm the stacked grid and mapping before indexing a windowed fixed-record survey. Choose **Index whole file** and enter inclusive inline and crossline limits. Use existing positions in storage order. The estimate counts record bytes for the requested rectangle. Actual reads, index memory, decoded samples and display buffers have separate costs.

**Open full-resolution region** orders source positions in a worker, reads nearby records together and places them into grid order. Use **Cancel** during indexing or reading to keep the current selection. Save edits before completing a switch. Missing bins, mixed timing in the header scan and duplicate bins prevent loading an inconsistent region. The index limit remains three million records. Region capacity depends on trace length and never exceeds 300,000 traces. Very sparse or widely separated source records can still require many reads.

[Illustrated regional access guide](docs/feature-log/3.5.0.pdf)

## 3.4.0 · Survey inspector

In **Slice position**, type a coordinate and press Enter to snap to the nearest available position. Previous and next step through the axis in storage order. With a field focused, use Up for next and Down for previous. Line labels can decrease along an axis.

**Amplitude display** accepts 5–500% gain. The buttons adjust gain by five percentage points. Choose a vertical scale preset or enter a custom 25–250%. Reset restores unit gain and scale and clears reverse polarity while keeping the palette. Wiggle spacing and stroke use pixels. GPU clipping and opacity use percentages. Display adjustments leave source samples intact.

[Illustrated inspector guide](docs/feature-log/3.4.0.pdf)

## 3.3.0 · Desktop workspace

Use the **File**, **Survey**, **View**, **QC**, **Process**, **Interpret** and **Window** menus or the compact toolbar. **QC → Sample gate and planned grid** opens interval checks. **View → Linked sections** follows the current position in a 3D grid. Drag the Survey explorer divider to resize it. Double-click the divider to reset its width. The browser remembers width and visibility when local storage is available.

Right-click the main display for commands specific to the view. A valid sample, map point or trace row offers trace inspection, spectrum and, for supported grids, linked sections. Check the source ID before following a point. Dense map points can overlap. Solid and GPU volume displays provide view commands without individual trace picking. The three-dot button also opens display commands.

| Shortcut | Action |
| --- | --- |
| Ctrl+O or Cmd+O | Open survey |
| F10, arrows, Enter, Escape | Navigate and dismiss menus |
| Shift+F10 | Display commands |
| F9 | Hide or show Survey explorer on desktop |
| Left / Right or Home on the divider | Adjust or reset width |

The operating system or browser may reserve shortcuts. At narrow widths, use the menus or scroll the toolbar. The explorer moves below the display.

[Six-page illustrated guide](docs/feature-log/3.3.0.pdf) · [Feature log](docs/feature-log/README.md)

## 3.2.0 · Workstation setup

Select **App** at the lower left to see the launch mode and check offline startup files. Choose **Install Seis3D** when the browser offers installation, or check the Edge or Chrome menu. Browser installation depends on the platform and profile. This release does not include a signed Windows package.

Use **Check files** before disconnecting. If files are missing, reconnect and choose **Restore app files**. This checks cache entries for presence only. Keep original surveys and export unsaved changes separately. For a practical check, reopen the installed application offline and confirm the demo loads.

[Illustrated feature log](docs/feature-log/README.md) · [Setup and recovery PDF](docs/feature-log/3.2.0.pdf)

## 3.1.0 · Dense fold maps

**Map → Grid QC → Scan original file** now sorts cells in a background worker and transfers a compact table to the viewer. **Find cell** searches that table directly. Switching between fold and directional coverage uses cached maxima for grouped markers. Each maximum is independent, so the two layers may highlight different cells within one marker. Use repeated clicks to inspect individual cells or enter exact indices.

The 300,000 occupied cell limit still applies. The transferred table needs 72 bytes per occupied cell, about 20.6 MiB at the limit. Scanning, grouping, rendering, decoded traces and CSV export need additional memory. See [acceptance checks](ACCEPTANCE.md) for a repeatable local benchmark.

## 3.0.0 · Fold across file windows

A cell can contain traces on both sides of a window boundary. In **Map → Grid QC**, **Compute fold** uses the loaded selection. Choose **Scan original file** to include every original record, ignoring edits and selection filters. This option appears for windowed fixed-record SEG-Y and SU files with an exact record layout and for linked extracts that retain access to that file. Use projected source, receiver or midpoint coordinates, or SEG-Y CDP coordinates. Confirm the CRS and units before choosing a square grid.

The scan reports progress and can be cancelled. It reads blocks of up to 8 MiB or one larger record. Memory for the map grows with occupied cells. Above 300,000 occupied cells the scan stops without displaying partial coverage. Increase the cell size and retry. Check excluded coordinates and conflicting length headers before interpreting fold. The original-file CSV includes scope, fold, absolute header offset range, directional coverage and the first and last one-based source IDs per cell. These endpoints may have unrelated records between them.

**Save your work before opening a cell.** Use **Find cell**, then **Open original cell**. A second pass loads matching records in file order and replaces the working data. The usual trace and sample limits apply. Oversized cells are refused in full. Export the trace map from this extract to list its members, then return to the source window. The whole-file map keeps no full list of trace IDs per bin.

## 2.3.0 · Linked fold and directional coverage

Open **Map → Grid QC** on SEG-Y or SU. Choose source, receiver, CDP (SEG-Y) or midpoint. Enter the X and Y origin and a positive square cell size in projected coordinate units. Use decimal notation without exponents. Choose **Compute fold**. The calculation uses the current selection and loaded window. Confirm the projection and length units independently.

Click a cell, enter its integer X and Y indices and choose **Find cell**, or step through occupied cells with **Previous** and **Next**. The index is the floor of (coordinate − origin) divided by spacing. A point on an upper boundary belongs to the next cell. Negative indices are valid. For example, at origin 0.1 and spacing 0.1, coordinate 0.3 belongs to cell 2. Decimal arithmetic on the original coordinate words avoids floating-point boundary drift.

Switch color between **Trace fold** and **Occupied 30° sectors**. Direction runs clockwise from grid +Y, source to receiver. A coincident pair can contribute to fold without contributing a direction. The sector count measures directional diversity, independent of whether the traces are live. Dense maps group small cells into markers colored by the maximum value. Click again to cycle individual cells. Use integer indices or the CSV for precise identification.

**Inspect traces** opens the contributors in selection order. **Export cells CSV** retains the original first five columns and adds geometry, bounds and coverage. **Trace membership CSV** lists original record IDs, signed header offsets and valid grid azimuths by occupied bin. Both exports cover all computed cells, excluding unusable coordinates. The display counts exclusions. Fold represents assigned traces within the selection. It does not estimate coverage beyond that scope.

## 2.2.0 · Offset and azimuth sectors

In **QC**, choose **Acquisition** under Header checks, then **Offset & azimuth**. The analysis starts from the current selection in the loaded SEG-Y or SU data. Choose absolute signed-header magnitude (byte 37) or horizontal distance calculated from scaled source and receiver XY. Verify length units and projection with the supplier. No geographic conversion is applied.

Azimuth runs clockwise from grid +Y toward +X, from source to receiver. Both filters include the lower limit and exclude the upper limit. Leave **Below** empty for no upper offset bound. Use 315 to 45 degrees for a north-crossing sector or 0 to 360 for all directions. To isolate a line enter its signed four-byte header word and ID, including zero if required. A blank ID keeps all lines.

Choose **Measure**. Each 30-degree wedge has area proportional to the count within the offset range. Gold shows the matching subset. The table gives exact counts. A range button replaces the angle limits and measures again. **Download scoped CSV** records each trace in the line scope, original ID, filter settings, geometry, offsets and first reason for exclusion. **Inspect matches** opens matching traces in selection order. Use **QC → All traces** to reset the loaded selection.

The directional check excludes a zero source or receiver pair, a coordinate unit code other than 1, and coincident stations, in that order. Zero pairs may be legitimate local origins. These exclusions also apply to the azimuth attribute. **Map → Grid QC** requires linear coordinates for distance and fold, skips missing or unavailable locations and counts coincident traces toward fold. A zero-length vector has no bearing. Fold cells default to a zero grid origin and +Y up. Filtered or partial loads cannot establish full-survey coverage.

## 2.1.0 · Common receiver gathers

Open **Survey scan → Import assessment → Receiver XY by signed offset** on SEG-Y or SU. The fields start with the current trace’s valid receiver coordinates or the first usable pair in the loaded records. Enter both scaled coordinates in the file’s length units. To isolate a survey line, enter its signed four-byte header word and ID. Blank line fields include all lines. Confirm the CRS, length units and line mapping before combining records from different acquisition passes.

**Inspect gather** replaces the selection with matches from all loaded records. **Search entire file** is available for supported fixed-length windows and their original-file extracts. Save edits before opening an extract. The section orders traces by signed offset (byte 37), with ties in source order. **Export → Trace map** records the original trace IDs, coordinate scalar, unit codes, scaled source and receiver pairs, signed offsets and selection criteria.

The receiver words start at bytes 81 and 85. A positive scalar at byte 71 multiplies, a negative scalar divides by its magnitude, and zero means unity. Comparison uses exact equality after scaling in browser number precision. There is no tolerance, CRS conversion or proximity search. A single zero component is allowed. The count of zero pairs includes all (0, 0) records, even if that origin is valid in your survey. The second exclusion count covers remaining records with coordinate unit code other than 1. The summary counts apply within the requested line scope. Coincident stations can share a pair. A match alone cannot verify station identity.

## 2.0.0 · Linked navigation

In **3D volume → Intersecting slices**, click or tap a seismic plane. The amber ring moves to the selected sample and all three planes intersect there. The camera stays in place. Hover for a preview. Drag to orbit, Shift-drag to pan and use the wheel to zoom. Use ↑ and ↓ for samples, ← and → for inline, and Shift + ← or → for crossline when focus is outside form controls.

Read the original trace number and amplitude under **Slice position**. Choose **Linked sections** to inspect the same location in four panes. Open **Trace plot** to see the sample marker, click the waveform to move it and return to **3D volume**. For another session, save a view under **Project**. For mapped 2D lines, use **Linked 2D** and choose **Open trace** to carry the sample to the trace plot.

Picking uses the frontmost finite seismic sample at the pointer. A transparent gap can expose a deeper slice. If only a missing bin is hit, Headers and Trace plot stay disabled until a populated bin is selected. Edge-on planes cannot be picked. The block and GPU modes and horizon overlays have no direct picking. Dense slices can display peak amplitudes from multiple cells per pixel. Use the numeric controls and readout for precise sample values.

## 1.3.0 · Linked 2D line navigation

For SEG-Y and SU, open **Survey scan → 2D line geometry**. Check the line and position words, then choose **Apply and check → Navigate selection**. After mapping, **Linked 2D** is also available from Section, Map and Trace plot. Navigation uses only selected traces. Choose a signed line ID or use the arrows. Enter a CDP or position and press **Find / next** repeatedly to inspect each matching record in source order.

Click the section, location plot or waveform to move the cursor. Use the Record and Sample sliders with arrow keys for individual steps. **Open trace** transfers the original record and sample to the viewer. Close to leave the selection unchanged. The section pages through up to 256 records at once, reducing that width for long traces. It displays sample indices. The readout uses the selected trace’s timing when available. Verify mixed timing before comparing events. The waveform and readout use current amplitudes, independent of the A/B reference display.

The map uses scaled source X and Y only when every selected record on the line declares linear coordinates and has a nonzero coordinate pair. Otherwise it plots position against record order. The fallback has no geographic scale. Click coincident points again to cycle records. Check the coordinate system and units independently. Gaps are estimates within the selection, and zero positions may be unset.

## 1.2.0 · Saved 3D views

Select a populated bin in **Intersecting slices**, **Solid block** or **Linked sections**. Open **Project → Saved survey views**, choose one of three slots and press **Save view**. Reopen the same survey and region, choose the slot and press **Restore**. This restores inline, crossline, sample, mode, gain, vertical scale, polarity, palette and camera. Pan uses screen pixels. If the viewport changed, use **Reset** to recenter.

Use raw data with no prediction overlay or velocity depth conversion. Processing, GPU settings, filters and interpretation edits are outside the saved view. Changed custom palettes require the original colors. Each save and restore reads the loaded trace headers, decoded samples, grid, axes and source record order in memory. This may take time for large windows. A mismatch leaves the current view unchanged. The check covers loaded records only and cannot verify the entire source file or its CRS.

Slots persist in this browser using local storage and require Web Crypto on HTTPS or localhost. The record includes a filename, bin labels, source record number, display settings and fingerprint. It contains no trace samples or headers. **Replace view** overwrites the chosen slot. Use **Clear slot** on shared devices. Browser data removal also clears views. Project JSON and temporary pins remain separate.

## 1.1.0 · Linked sample inspection

Choose **3D volume → Linked sections** on a grid with unique bins. Click an inline, crossline or horizontal slice to position the cursor. Click the waveform to change just the sample. With focus outside form controls, use ↑ and ↓ for samples, ← and → for inlines and Shift with ← or → for crosslines. For dense traces use the keys or the slice position controls to reach individual samples.

The readout shows the original one-based source record, zero-based sample, available time or depth and raw or processed amplitude. The trace input in **Trace plot** still counts within the loaded extract. For a missing bin, select a populated cell to enable **Headers** and **Trace plot** again. Non-finite amplitudes appear as gaps and read as n/a. Slice colors can summarize peaks over multiple samples at reduced resolution. Use the numeric readout for the actual cursor sample.

## 1.0.0 · Import and survey review

Start with **Open file → Survey scan**. Check the geometry and stack assessment, then open **Survey info** for the source and loaded counts, sampling evidence and unit warnings. Use **Project** to compare snapshots across surveys. Run **QC → Sample gate & planned grid** to inspect amplitudes and follow a map cell back to its original trace.

The [import capability matrix and acceptance guide](ACCEPTANCE.md) describes the tested layouts, independent reference checks, memory limits and reproducible local test command. The 1.0 milestone covers import and metadata review. Treat stack classification as a screening aid and verify the supplier’s header mapping and coordinates before use.

## Offline project review in 0.9.11

Open a survey and choose **Survey info → Pin to project**, or use **Project → Pin current survey**. Load another survey and pin it to compare the two. Each pin has a separate number, so you can compare two files with the same name or two selections from one file. Pinning captures the survey information at that moment. Later changes to the active selection leave the snapshot unchanged.

**Project** compares source, loaded and selected counts, grid and line geometry, time or depth sampling, coordinate units, header interpretation and warnings. Scroll within the table for additional columns and rows. The header and field labels stay visible. **Differences only** shows rows whose displayed values differ across the pins. Rows with no available values are omitted. The comparison checks the listed metadata fields. Equal ranges cannot establish sample equality, bin-by-bin correspondence or spatial registration. Check coordinates, datum and acquisition geometry separately.

**Remove** deletes one pin from this tab. Reloading or closing the tab clears all pins. Neither action changes the survey files. Pins retain metadata without holding open source files or sample arrays. **Download project JSON** saves the numbered survey snapshots under `entries` in schema `seis3d.project.v1`. Review filenames, line identifiers, ranges and CRS hints before sharing. This report cannot reopen a survey or restore picks, processing or layouts.

With the local viewer on port 8173, run `python test_project.py`. The test disconnects Chromium from the network after the initial load, then checks SEG-Y, SU, ZGY and NumPy comparisons, a partial extract, duplicate filenames, keyboard controls and a 390-pixel viewport.

## 2D seismic lines in 0.9.10

Open a SEG-Y or SU file and choose **Survey scan → 2D line geometry**. Enter the one-based start of the signed four-byte line identifier and the CDP or trace identifier. Leave the line field blank to treat the loaded records as one line. Byte 21 is the conventional CDP start. Check the line word against the supplier’s specification. The two words must be separate. These settings are independent of the inline and crossline grid and the shot grouping.

Enter the expected positive increment between positions, even for descending lines. **Apply and check** reviews all loaded records. The table shows the first 50 lines in encounter order. Enter a signed line ID and choose **View loaded traces**. The section retains every offset and orders traces by original source record. Its horizontal labels use the chosen position word. Horizontal spacing is by trace, so gaps and variable fold do not represent physical distance.

- Position zero is counted separately and excluded from spacing and repeat calculations. Line ID zero groups all such traces, including unset line IDs.
- Each nonzero position after its first occurrence on the same line counts as a repeat. Repeats may reflect normal prestack fold. Different lines can share position numbers.
- Possible gaps use consecutive sorted distinct nonzero positions. A difference of six at increment two implies two possible missing positions. A difference of five counts as one off-step interval. No positions are inferred beyond the observed ends. A partial window can overstate gaps.

For fixed-length files opened in windows, **Find line in original file** searches across windows. It requires a mapped line word and an available original file. Save edits and picks before replacing the workspace. Matches must fit the decoded trace budget. **Return to source window** restores the original window with the mapping.

**Survey info** reports loaded totals. Its JSON includes `geometry.line2D` and up to 50 per-line summaries in `firstLines`. While mapping is active, **Export → Trace map** adds the mapped words and IDs, coordinate scalar and unit code, and scaled source and receiver XY. These values retain the trace coordinate units. Verify units and CRS before comparing coordinates. Clearing the mapping keeps the existing trace selection.

Run `python test_line_geometry.py` with the viewer on port 8173 to check reversed numbering, repeated positions, mixed units, scaled coordinates and cross-window selection.

## SEG-Y revision 2 layout checks in 0.9.9

Open a revision 2.0 or 2.1 survey and compare the declared trace count in the header preview with the fixed-length estimate. After import, **Survey scan** and **Survey info** compare the declaration with the source record count. A zero declaration means unknown. Windows, regional extracts and shot or CDP searches keep the original source count. A mismatch leaves readable records available for investigation and raises a warning in the viewer and QC evidence. A partial fixed-length record stops import. Verify the delivery before using a mismatched file.

The survey JSON field `segy` includes `countStatus`, the hexadecimal byte-order marker, extended text count, effective offset, revision 2.1 survey type code and notices. Nonzero `declaredTraces` and `declaredOffset` are decimal strings to retain unsigned 64-bit precision. Zero maps to null. Offsets count bytes from zero. The import dialog's first trace byte is one-based.

A nonzero first-trace offset takes precedence over the extended text count. This reader expects a 3600-byte header followed by whole 3200-byte text blocks within the 16 MiB header limit. The explicit first-byte setting overrides the header. Without an offset, a text count of −1 requires an EndText stanza. Pair-swapped data, unrecognized revision 2 byte markers, extra trace headers and trailers are unsupported. With a zero marker, conventional revision 2 files default to big endian. Revision 2 files marked variable are scanned for trace lengths regardless of file size, subject to the two-million-record scan limit. Only force a fixed sample count after checking the source specification.

See the Binary File Header tables in [SEG-Y 2.0](https://seg.org/wp-content/uploads/2025/11/seg_y_rev2_0_mar2017.pdf) and [SEG-Y 2.1](https://seg.org/wp-content/uploads/2025/11/seg_y_rev2_1-oct2023.pdf). In 2.1, bytes 3509–3510 describe the survey type. In 2.0 they belong to the additional trace header count. Run `python test_rev2_layout.py` with the viewer on port 8173 for synthetic checks of both orders, count conflicts, offsets and source identity.

## NumPy export with survey axes in 0.9.8

In **Export & cache**, set **From** and **Through** to the first and last sample indices, starting at zero. Select **Download NPY + axes (.zip)**. Extract both files into the same directory and open them together in Seis3D. To check the pair in Python after extraction, run the following in that directory.

```python
import json
from pathlib import Path
import numpy as np

a = np.load("survey.npy", allow_pickle=False)
axes = json.loads(Path("survey.npy.json").read_text(encoding="utf-8"))
assert list(a.shape) == axes["shape"]
start, step, unit = axes["vertical"]
print(a.shape, axes["inline"], axes["crossline"], start, start + step*(a.shape[-1]-1), unit)
```

The ZIP stores float32 samples and a matching `seis3d.axes.v1` file. Cropping advances the origin by the first sample index times the survey interval. Editing the SEG-Y export interval leaves this sampling unchanged. The active processing result is exported when present. Keep a separate record of processing, trace identities, acquisition headers, CRS and world coordinates. The pair contains none of those details.

Use a single inline with at least two crosslines, or a complete rectangular grid in loaded order with crosslines varying fastest. Regular skips and descending integer labels are supported. A single inline becomes a 2D array. Its inline increment is unused and defaults to one when no input axis file supplies it. For SEG-Y and SU, verify stacked geometry and grid words before export. A stacked sort code or explicit stacked grid selection is required. Check the labels against the survey specification.

Unknown sampling, conflicting headers, unlabelled array axes, irregular spacing, repeated positions and reordered traces can prevent paired export. For other layouts use the separate **NumPy** and **Trace map** downloads. The browser test `test_numpy_pair.py` checks ZIP integrity, all samples, axis labels and browser reimport for a cropped depth cube and a time section.

## Python survey axes in 0.9.7

Select an NPY array and its matching **.npy.json** file together in **Open file**, or drop both files on the viewer. The following Python example creates a small synthetic survey with decreasing inline numbers, three-unit crossline spacing and a time axis starting at −4 ms.

```python
import json
from pathlib import Path
import numpy as np

a = np.arange(6*11*8, dtype=np.float32).reshape(6, 11, 8)
np.save("cube.npy", a)
axes = dict(schema="seis3d.axes.v1", shape=a.shape,
            inline=[2000, -2], crossline=[100, 3], vertical=[-4, 2, "ms"])
Path("cube.npy.json").write_text(json.dumps(axes, allow_nan=False), encoding="utf-8")
```

Each horizontal pair gives the first label and signed nonzero integer increment in storage order. A 2D array uses shape `[traces, samples]`. Set `inline=[42, 1]` for a constant line ID of 42 and use `crossline` for the trace labels. A 3D array uses `[inlines, crosslines, samples]`. The vertical triple specifies origin, positive increment and unit. Use `"ms"` for time or `"m"` for depth. For example, `[150, 2.5, "m"]` places sample 7 at 167.5 m.

Check **Survey info** and the downloaded JSON field `arrayAxes` for the original axes. In **Survey scan**, enter regional bounds in storage order, even when the first label is larger. In planned-grid QC use ascending limits and positive steps. Portable caches retain the axes. SEG-Y time export requires representable headers. For a matching sidecar use the paired ZIP export above.

The UTF-8 JSON file must match the full filename and shape and fit within 16 KiB. Check that it belongs to the correct survey. Name and dimensions alone cannot prove registration. These labels provide no XY transform, CRS or acquisition headers. Sidecars apply to the primary NPY import. Open NPY alone for index coordinates. Extract NPZ members to NPY first to provide physical axes.

## Survey information in 0.9.6

Open **Survey info** in the workbench or **Survey scan → Survey information & JSON** after import. Check source, loaded and selected trace counts before interpreting the ranges. The panel scans the loaded records, including records outside the selection. A preview, window or extract cannot establish consistency across the entire source.

Compare the effective vertical axis with binary and trace intervals, delays and layout overrides. For example, a user interval can enable a common time axis while the panel still shows conflicting header values. ZGY depth is displayed in metres when the conversion is available. NumPy storage indices alone establish neither physical sampling nor stack status. Verify inferred gather type and CRS hints independently. Empty bins count gaps in the product of observed inline and crossline values. Entirely absent lines cannot be detected this way.

**Download survey JSON** saves a local snapshot using schema `seis3d.survey.v1`. The `sourceRange` field uses inclusive one-based record numbers and is null for regional or gather extracts. Unavailable quantities use null. Review filenames, ranges and CRS hints before sharing. The export excludes trace samples and raw headers.

The browser tests in `test_import_matrix.py` and `test_interpret.py` compare downloaded snapshots with known SEG-Y, SU, NumPy and ZGY fixtures, including mixed units, conflicting timing, a depth conversion and partial reads.

## Multi-line shot navigation and acquisition QC in 0.9.5

When field record IDs restart on different acquisition lines, open **Survey scan → Shot navigation and acquisition QC**. Verify the trace header definition with the supplier. Enter the first byte of the signed four-byte line word and select **Group shots by line**. Allowed starts are 1–5 or 17–237. Bytes 9–16 are reserved for the field record and channel. Zero-filled line words group together. An unset line cannot be distinguished from a genuine line zero.

- **Navigation** opens the Shot gather section. The caption shows line and shot. The slider and gather number follow first occurrence within the loaded records, starting at one. Playback and single-shot processing use these groups. An individual window may contain only part of a group.
- **Acquisition QC** checks repeated channels within each line and shot, including across windows in a full-file scan. Acquisition neighbor comparisons stop at group boundaries. The Shot CSV adds separate line byte and line ID columns. The shot table counts extra occurrences while the repeated-channel finding identifies all records involved.
- **Scope** remains independent of trace filters. Navigation groups all loaded records. Shot gather QC summarizes the selected traces. To restrict selection or whole-file search to a specific line, also supply the line byte and ID under **Select traces**. Stacked QC and CDP grouping remain unchanged. Original-file scans exclude local header edits.
- **Shot ID only** restores the default grouping. Reset grouping before editing the active line word. Recheck the byte assignment when opening a different file.

Run `python test_shot_lines.py` with the local viewer on port 8173. The test compares interleaved SEG-Y and SU records against Python counts, isolates a processing preview to one group, and checks a genuine duplicate split across a 300,000-trace window boundary.

## Separate repeated gather IDs by line in 0.9.4

If a shot or CDP identifier restarts on each line, open **Survey scan → Import assessment** and enter its **Header ID**. Check the delivery specification for a signed, four-byte line identifier in the trace header.

1. Enter its first byte in **Line byte** (one-based, 1–237). The line word cannot overlap the selected shot or CDP ID. Only use byte 189 if the supplier confirms it holds the intended identifier. SU layouts may use that location for floating-point data.
2. Enter **Line ID**. The reader compares the signed integer exactly in the file's byte order. Zero selects zero-filled words too. It cannot distinguish an unset field from a real line zero. Leave both fields empty to include all lines.
3. Choose **Inspect gather** for loaded headers or **Search entire file** for the original fixed-record file when available. The evidence counts above the controls still describe all loaded lines. The selected section follows the filtered trace list. The Shot gather view groups by shot alone unless you enable line grouping above.

The selection summary, selection QC reports, trace-map CSV and regenerated SEG-Y text header record the filter applied to the source. A new selection clears the filter label. Full-file QC retains its own unfiltered scope. Save the trace map with exports because output header words may be rewritten or omitted during conversion.

The synthetic cross-window test uses byte 17 as a fixture convention only. It verifies interleaved IDs, negative and zero line values, rejected incomplete and overlapping definitions, stable ordering and export evidence on SEG-Y and SU.

## Whole-file gather search in 0.9.3

For a windowed, fixed-length SEG-Y or SU file, open **Survey scan → Import assessment**. Choose **Shot by channel** or **CDP by signed offset** and enter the nonzero header ID. You can search for an ID absent from the current window.

- **Inspect gather** selects matching records already loaded. The selection can be incomplete.
- **Search entire file** reads the original file locally. It includes all records matching the signed 32-bit word at byte 9 (shot) or 21 (CDP). Channels sort in ascending order, as do signed offsets. Ties keep source order. IDs reused on multiple lines can combine unrelated records.
- Save edits and interpretations first. A successful search opens a new workspace using original headers and samples. Cancel, no matches and oversized results leave the previous workspace intact. **Return to source window** reopens the original file at the previous offset. Saved caches retain source IDs without the file handle.
- Use **Export → Trace map** with your exported samples to retain the original one-based trace numbers. Plot controls use local trace numbers. Mixed timing disables uniform-time operations.

Each search reads the file sequentially in approximately 8 MiB blocks or one record if larger. There is no persistent index. Matches must fit the existing decoded window budget (at most 300,000 traces and approximately 192 MB including header allowance) and a separate 192 MB limit on matched encoded records. The current view, temporary buffers and browser overhead require additional memory. The reader rejects oversized results without truncating them. Variable-length records, arrays and detached caches do not offer this search.

Run `python test_gather_search.py` against the local server on port 8173. The test compares SEG-Y and SU results with NumPy using 300,009 records each, including ties, mixed timing, cancellation, absent IDs, oversized matches, navigation and CSV trace identity.

## Import assessment and gather inspection in 0.9.2

Open **Survey scan → Import assessment**. Check the active view, loaded scope, import choice, SEG-Y sort code and header QC mode separately. A grid alone cannot establish stack status. A stacked sort code or a manually selected stacked grid with varying offsets at the same CDP warrants review. The assessment leaves your settings unchanged.

For SEG-Y and SU the assessment counts nonzero field records (byte 9) with distinct positive channels (byte 13) and nonzero CDPs (byte 21) with differing signed offsets (byte 37). Numbers are one-based byte positions. These patterns or common-source, common-receiver or common-offset sorting suggest prestack data. Verify the supplier's definitions. Zero may be a legitimate ID on some surveys and is excluded here. Repeated identifiers across lines can mix unrelated traces.

When either pattern exists, choose **Shot by channel** or **CDP by signed offset**, enter a nonzero ID and click **Inspect gather**. This replaces the selection with matching loaded records in ascending order, preserving file order for ties. It includes every matching trace even when a channel is missing. Use **Run QC → All traces** to restore the loaded selection. Windows and regions may contain partial gathers.

| Browser fixture | Expected behavior |
| --- | --- |
| SEG-Y line with zero IDs | Trace section, insufficient evidence |
| SEG-Y stacked cube | Grid with declared sorting |
| SEG-Y stacked choice and CDPs with varying offsets | Conflict warning, import choice retained |
| SEG-Y and little-endian SU with interleaved shots | Likely prestack, trace IDs preserved when sorting |
| NumPy line, NumPy cube and ZGY cube | Array geometry, stack status unknown |

Run `python test_import_matrix.py` with the viewer on port 8173, NumPy, OpenZGY, Playwright and Chromium. These synthetic cases cover eight inputs. The matrix does not certify field geometry or support for arbitrary multidimensional prestack arrays.

## Linked QC map in 0.9.1

Open **Run QC → Sample gate & planned grid → Measure selection**. Choose RMS, absolute peak, crest factor or finite sample count. Click a cell and select **Inspect original trace** to open its waveform. Grids use observed inline and crossline indices. Other data follows selection order. When several traces share a cell, it shows the highest finite value. Use the CSV for individual measurements.

## SEG-Y, QC and attributes in 0.9.0

1. Open a survey and check **Open SEG-Y** against the delivery specification. Verify the first record, encoding, interval, byte order and grid bytes. Codes 7, 9, 12 and 15 now cover signed and unsigned 24-bit and 64-bit samples. The display and calculations use float32. Keep the original for exact integer work.
2. Choose **Run QC → Sample gate & planned grid**. Enter inclusive, zero-based sample bounds and optional minimum and maximum trace RMS. **Measure selection** computes on original finite samples. **Inspect exceptions** selects traces outside the limits or without any finite samples in the gate. **Trace attributes CSV** records source IDs, bins, bounds, valid counts, mean, RMS, absolute peak, first peak sample, crest factor and status. Blank limits leave that side open. A zero RMS has no crest factor. Full-file scans use the complete trace without these optional gate limits.
3. Choose **Workbench → Attributes**. Pick an output, enter the radius in samples for a windowed measurement, and select **Apply**. For example, radius 8 spans 17 samples in the interior. Use **B** to compare with the source. The job uses the entire loaded window, including traces outside the active selection. Each calculation starts from original samples.
4. Choose **Export** with the desired result active. SEG-Y includes the output name and nominal window length on text card C05 for windowed attributes. Select NumPy for results containing blanks and save the trace map alongside the array. The portable cache contains original samples. Record the radius and input window when comparing exports.

| Attribute | Calculation |
| --- | --- |
| Window RMS | Square root of the mean of squared amplitudes |
| Mean absolute amplitude | Mean of absolute amplitudes |
| Window energy | Sum of squared amplitudes without sample interval weighting |
| Amplitude standard deviation | Population standard deviation about the local mean |
| 3D semblance | Sum of squared trace sums divided by trace count times total squared amplitude, over a 3 × 3 neighborhood and the vertical gate |

Windows shorten at trace ends. Single-trace statistics omit nonfinite samples. Missing central samples remain blank. Semblance uses a regular grid with unique occupied bins, skips absent bins and needs at least two traces. A vertical sample contributes only when all participating traces have finite amplitudes there. Zero energy yields a blank. The calculation has no dip correction. Dipping events, grid edges and cropped neighborhoods affect the result. Load a one-bin margin around a target area when possible.

Read the [audit and validation notes](AUDIT.md) for scope, regression coverage and remaining limits.

## Earth map in 0.8.8

Open **Earth map** from the workbench or Survey scan. Seis3D checks decoded SEG-Y text (EBCDIC or ASCII) for an EPSG identifier or WGS84 with a UTM zone and hemisphere. It plots the loaded traces, including traces outside the active selection. Review the coordinate pair, position and skipped count. Choose **World**, **Region** or **Local** for context. The north-up detail shows each usable position with approximate dimensions. Natural Earth outlines are generalised and unsuitable for navigation or legal boundaries.

If the CRS is missing or ambiguous, click the approximate survey region on the world map. This suggests a six-degree WGS84 UTM zone. Verify the datum, zone and hemisphere with the supplier and correct the code before **Map survey**. A region alone cannot establish the CRS. Special zones, including Norway and Svalbard, may require manual correction. Never reinterpret a different datum as WGS84.

- WGS84 UTM in metres uses EPSG 32601–32660 or 32701–32760. SEG-Y requires linear coordinate units and a metric measurement system. Verify metres independently for SU. ZGY needs consistent control points and declared horizontal metres.
- EPSG 4326 uses X longitude and Y latitude in decimal degrees or arc seconds (trace unit 3 or 2). SEG-Y and SU use the coordinate scalar at byte 71. Select source, receiver or SEG-Y revision 1+ CDP coordinates as appropriate.
- **Confirm location for client report** saves the displayed map with the current loaded dataset for the selection report. Reconfirm after changing the input or editing headers. Mapping runs in the browser without remote map tiles.

## Survey boundaries and exclusions in 0.8.8

In **Run QC → Sample gate & planned grid**, enter both axis ranges and expand **Boundary and exclusions**. Paste vertices or open a local CSV. Each line gives the ring name, inline and crossline. Use survey annotations in perimeter order. Alternatively, choose native survey XY or WGS84 UTM (CSV header `ring,x,y`) or WGS84 geographic coordinates (`ring,longitude,latitude`, decimal degrees). Confirm the survey CRS, units and axis order independently. For WGS84 conversion enter the survey UTM EPSG code (32601–32660 north or 32701–32760 south) and the source code for UTM input. Conversion uses bundled Proj4js locally. Other datums require matching native XY.

SEG-Y revision 1+ needs linear CDP XY at bytes 181 and 185 scaled by byte 71. The affine fit checks every loaded trace with a maximum residual of 0.1 annotation units. Window fits extrapolate beyond the loaded area. ZGY requires consistent control points. WGS84 conversion requires declared metres. Edges are straight between converted vertices. Densify long geographic edges before import. Converted values within 1e-7 of integer annotations snap to those integers. Measure the selection and check the footprint before scanning. Export the findings CSV for paired input and converted vertices.

Test with `python test_coordinates.py` against localhost port 8173 using NumPy, segyio, pyproj, Python Playwright and Chromium.

```csv
ring,inline,crossline
boundary,100,900
boundary,100,2000
boundary,900,2400
boundary,1250,1100
exclude1,300,1200
exclude1,500,1200
exclude1,500,1450
exclude1,300,1450
```

Rings close automatically. Use one optional `boundary` ring and optional `exclude1`, `exclude2` and subsequent numbered rings. Without an outer ring the rectangular grid is used. A planned bin centre must be on or inside the outer boundary and strictly outside every exclusion. Overlapping exclusions count once. Self-intersections, invalid rings and empty plans are rejected. The uploader accepts files up to 1 MB. Rings are limited to 2,000 vertices each and the number of planned inline positions times total vertices must be at most 30 million.

Both **Measure selection** and **Scan entire file** apply these rules. Gray positions are outside the plan. Delivered records there are listed as **Outside footprint** in the grid CSV. Off-grid records fall beyond the axis bounds or do not match the increments. An entire inline or crossline is missing only if it has expected bins but none were delivered. The grid CSV lists ring vertices and individual exception IDs. The HTML report includes an expandable vertex list.

Run `python test_boundary.py` with Shapely 2.1 or later installed alongside the test dependencies. The test uses a synthetic 302,493-trace SEG-Y and verifies every missing range against Shapely. The viewer itself requires no Shapely installation.

## Planned grid coverage in 0.8.5

Open **Run QC → Sample gate & planned grid**. For each axis enter the first and last integer annotation and a positive increment separated by commas. For example, inline `100,1298,2` and crossline `900,2427,3` define 306,000 expected positions. Each axis may have up to one million steps. A plan without boundary or exclusion vertices covers the entire rectangle.

**Measure selection** compares selected traces with the plan and calculates the sample gate over those traces. For windowed and regional files **Scan entire file** applies the plan in original record order across all windows and uses the complete sample range. When the whole file is loaded, select all traces and use **Measure selection**. Confirm mappings, particularly SU header locations, before interpreting results.

**Grid findings CSV** includes the plan, distinct occupied and missing counts, missing inline and crossline IDs, contiguous missing crossline ranges per inline, repeated positions and off-grid source IDs. Sum only the rows marked **Missing range** to reconstruct the missing-bin total. Missing lines intersect and should not be added to this total. The display prioritizes gaps in shared pixels. Repeated positions can be expected for prestack gathers.

A bin with dead or missing amplitudes can still have an assigned position. Compare the grid results with the amplitude findings and ZGY storage map. For arrays without physical annotations the grid uses index positions. The full survey report lists missing bins separately from the count of flagged traces because absent bins have no trace ID.

Run `python test_grid.py` against the local viewer on port 8173 to reproduce the cross-window validation.

## ZGY storage coverage in 0.8.4

**Run QC** shows coverage for selected traces in the loaded ZGY rectangle. **Scan entire file** reads the original volume and creates a separate map, report and findings CSV. Coordinates run in file order, including descending survey axes. Each trace has one map category, with absent storage taking precedence over stored non-finite samples. The findings table lists overlapping checks independently. Map pixels can combine several traces, so use the counts and CSV for exact results.

- **No storage** and **Partial storage** reflect absent full-resolution ZGY bricks. Confirm the intended survey boundary and mute policy before rejecting the delivery. These samples appear as NaN in the viewer.
- **Stored invalid** covers non-finite decoded samples in allocated bricks. The generic non-finite check includes both unallocated and invalid values.
- **All zero** requires a complete, finite trace of zeros. Partly missing traces no longer count as dead, even if all available amplitudes are zero.
- **Live** means the trace is complete, finite and contains a nonzero sample. Other amplitude or geometry checks can still flag it.

New portable caches preserve storage counts. Reopen the original ZGY for caches made with older releases. Run `python benchmark_zgy.py` with the local viewer on port 8173 to check regional and full scans, the edge bin, CSV and HTML evidence and the cache round trip.

## Survey geometry and shot review in 0.8.3

**Survey scan** displays a ZGY footprint when four finite control points define a consistent affine transform. The first three points determine the transform and the fourth must agree within one millionth of the grid span or 0.000001 native units, whichever is greater. The diagram shows the loaded grid centres, including cropped areas. XY appears in the trace table, header CSV and trace map. Coordinates stay in native units. Validate the CRS independently. The selection report includes the footprint of the loaded grid, even when filtered.

**Run QC → Acquisition → Shot gather QC** groups selected traces by field record (byte 9) and optionally by line. Choose a shot ID to isolate the selected records. The shot CSV lists source IDs, channel coverage, signed offset range, dead traces and finite-sample RMS. Channel gaps assume consecutive positive integers between observed limits. Boundary omissions require an acquisition plan. Repeats count extra records per channel. Confirm whether repeated channels are expected for multiple components. The selection report includes up to 20 shot IDs for gathers. Export the shot CSV for all selected IDs.

Run `python validate_zgy.py FOLDER` with OpenZGY, segyio, NumPy, Playwright and Chromium. Put the five [Equinor PyZGY test volumes](https://github.com/equinor/pyzgy/tree/ca7b54fbde97b6c52514bb113eb7832f432dc361/test_data) and the Viking file linked below in FOLDER. The test compares all samples and positions, checks the rotated trace map, rejects contradictory control points, checks the four gathers, and injects a channel repeat and gap into browser memory. These small ZGY fixtures do not establish compatibility with every vendor codec or survey layout.

## Field examples in 0.8.2

Review the sampled trace lengths and intervals in **Open SEG-Y**. For revision 0 with conflicting trace counts and an exact fixed-size fit, the reader stops for a decision. Use the binary sample count only after confirming the physical layout. The original trace values remain in the header table and QC flags. The fixed-length override is recorded in reports.

Choose **Run QC → Header checks**. Acquisition reviews source, receiver, offset and channel fields. Stacked reviews CDP coordinates instead, where defined. Stacked is selected for explicitly confirmed grids and detected volumes with sort code 4. Check the choice before reporting. Geographic range checks cover SEG-Y decimal degrees and arc seconds. They do not establish a CRS. Shot moveout can trigger shift checks. The trace RMS plots show original amplitudes with min/max values per column for dense selections.

### Reproduce the public-data check

Download these files to a separate folder and run `python validate_field.py FOLDER` with the same dependencies as test_roundtrip.py. No field data are bundled.

- [Equinor segyio F3 subset](https://github.com/equinor/segyio/blob/4b914fffeb11905953ab5ad9c989152dd2e1ee6f/test-data/f3.sgy) has 414 traces with 75 samples. The trace headers still specify 462.
- [Equinor segyio Viking tutorial](https://github.com/equinor/segyio/blob/4b914fffeb11905953ab5ad9c989152dd2e1ee6f/python/tutorials/viking_small.segy) has 480 traces with 600 samples. The trace headers specify 1500. The script chooses the 600-sample layout for this fixture.
- [Bruges F3 array](https://github.com/agilescientific/bruges/blob/905fe4fee2bd03f4852ecaacd9a004d84ed8441f/docs/data/F3_seismic.npy) uses 10 × 250 × 463 samples. The test compares array values and per-trace RMS. It does not infer acquisition metadata.

## Validation in 0.8.1

Full-file printable reports include client and reviewer fields, duration, source identity, sample totals and distinct flagged traces. The shift detector compares equal-length windows at all nine lags to reduce edge artifacts.

With the local viewer running on port 8173, run `python test_roundtrip.py` with NumPy, segyio 1.9.16, Playwright and Chromium. This checks array subset shape, sample values, bin annotations, interval and scaled delay and mute headers. Run `python benchmark_scan.py` separately with at least 2.18 GB of temporary disk space. It generates 131,072 synthetic traces, checks the final two defects and exercises both full-file downloads. Scan timing includes the initial window QC, excludes import and will vary with hardware and file layout.

## Delivery review in 0.8.0

Run QC screens the selected records. Use **Sample gate & planned grid** to measure original RMS over inclusive zero-based sample indices and compare selected bins to the specified survey extent. Counts include whole missing lines. Download a client report and CSV before changing the selection. The table offers geometry, acquisition and signal columns. Source IDs start at one.

For windowed SEG-Y, SU and NumPy or regional ZGY, RSF and Parquet, choose **Scan entire file** from QC with the original file open. This reads original records in source order, independently of filters, edits, processing or prediction layers. It has separate printable and CSV results. Closing cancels the scan. Reopen originals for cached or indexed subsets. Sample buffers are windowed, but summaries, duplicate maps and findings grow with trace count. Very large scans can exhaust browser memory. Validate coverage against expected trace totals.

Screening includes near-dead traces, flat runs, DC, long mutes, adjacent polarity and lag indicators, coordinate units and scalars, shot/channel repeats and offset consistency. Adjacent comparisons assume meaningful order. Mutes, clipping, prestack fold and steep events need human review. Detection thresholds appear in reports. A flag alone cannot establish a defect.

**Export** preserves regular ordered rectangular cube shape in NPY. Download the trace map for arbitrary selections. SEG-Y rev 1 export rejects fractional bins and intervals it cannot represent exactly. Compare checks ZGY control points and vertical domain. Spectra use cycles per metre for depth and cycles per sample for uncalibrated axes.

## Wiggle fill in 0.7.2

Choose **Positive fill** in the section toolbar or **Positive** under Variable area fill. The renderer draws the area after the outline. When entering a filled mode or loading a survey, a weak display is fitted once using the sampled 95th percentile of nonzero magnitudes of the displayed polarity. The same factor applies to every trace. **Display fit ×** shows the additional swing multiplier. It does not change the underlying data, QC measurements or density gain. Re-entering fill with opacity below 10% restores 85%. Manual adjustments still apply after fitting.

On a vertical section press **W**, choose **Both polarities**, then **High contrast**. Positive displayed amplitudes fill right and negative amplitudes fill left. Reverse polarity exchanges the sides. **Trace outline** hides or shows the line over the filled lobes. **Allow trace overlap** restores the wider swing across neighboring traces. Reset restores the separated display and 85% opacity. Sections with several samples per pixel show the largest positive and most negative excursion in each pixel row. Zoom vertically for exact zero crossings and individual samples. These controls affect display only.

Run `python test_wiggle.py` against the local server to check compressed and resolved traces, polarity, gaps and preferences.

## Direct imports in 0.7

Choose **Open file** or drag files onto the viewer. The bundled readers decode locally, including ZFP and Parquet compression. No converter, account or Python installation is required for viewing. The first page load downloads the readers with the rest of the app. Allow offline caching to complete before disconnecting.

| Format | What to select | How the viewer interprets it |
| --- | --- | --- |
| ZGY | One .zgy file | VBS revisions 2–4, float32 or scaled signed 8/16-bit storage, constant and ordinary bricks, standard float ZFP. Full resolution only. Check Headers for annotation increments, vertical domain, SI factors and control points. Missing bricks are deliberately reported as non-finite. Older VCS and revision 1 files are unsupported. |
| Madagascar | An inline .rsf or a detached .rsf and its named binary file | Pick both together or pick the header first. Native little-endian float32 and XDR float32 accepted. Axis 1 is samples. Axes 2 and 3 use indices. Recognized time units are s, ms and us. Depth in m or ft displays in metres. |
| Parquet | One .parquet file | One row per trace with an equal-length numeric list named samples. Optional ns, inline and crossline integers, uniform dt_us and delay_ms. Null samples and variable trace lengths are rejected. A unique, sufficiently populated grid enables 3D. Other columns remain in the original. |
| Python / AI | C-order or bounded Fortran-order numeric .npy or .npz, or raw data with dimensions | Use Open file for a primary volume or ML overlay for a prediction. Executable Python files are not seismic data. |

For large ZGY, RSF and Parquet inputs choose a rectangle using **1-based positions**. The limit is 300,000 traces or approximately 192 MB of decoded data. Parquet row groups, scratch buffers and graphics need additional memory. Change region reads again from the original file. Inspect and save results before switching. QC findings identify source rows. Viewer navigation is local to the region. QC does not automatically cover unseen areas.

Use **Compare** or **ML overlay** with ZGY, RSF or Parquet for matched datasets. Verify timing, orientation, spatial registration and units. ZGY and keyed Parquet use bin matching for volumes. A volume without keys follows ascending grid order. Raw control points are not a CRS transformation. No automatic resampling is performed.

[Third-party licenses](THIRD_PARTY.txt) · [Reader build instructions](codecs/README.md)

## New in 0.6

**Run QC → Client report** creates a self-contained HTML review for the current selection. Enter the client, project, reviewer and agreed acceptance criteria. Download it, open it in a browser and print to PDF. Pair it with the QC CSV. The report summarizes original amplitude statistics, header ranges, trace flags and optional prediction layer counts. It identifies partial windows and regions. Review flags and contractual criteria before signing.

The [optional Python utility](IMPORT.md) remains available for batch evidence generation outside the browser. Developer tests use Playwright, Chromium, NumPy, pyzgy, zfpy and PyArrow. Run all test scripts against a local HTTP server on port 8173. The delivery suite compares multi-brick ZGY arrays against OpenZGY, checks depth, paired and inline RSF, Parquet, offline reading, AI overlays and printable reports. Field data and client-specific acceptance criteria require independent validation.

## New in 0.5

- Press **W** on a vertical section. In **Wiggle traces → Variable area fill**, choose positive, negative, both polarities, both over density or classic ink. **Off** draws lines. High contrast uses coral and blue on dark backgrounds. Palette extremes remain available. If lobes are narrow, increase Swing or zoom in. Reset restores 85% opacity and high contrast. Time slices stay in density mode.
- **SU byte order** under Import mode applies to the next SU file or comparison. Auto stops when both byte orders fit the file length. Verify timing and amplitudes against a known trace. SU starts ungridded. In Survey scan, inspect documented inline and crossline words, confirm the stack and apply the mapping. SU d2/f2 can occupy bytes 189 and 193. SEG-Y export omits SU-specific bytes 181–240 and writes explicitly mapped inline and crossline values.
- **SEG-Y timing** compares nonzero trace intervals to the original binary interval. Conflicts disable uniform-time operations and SEG-Y export. Verify the source, then reopen with **Record layout overrides → Interval (µs)**. Raw conflicts remain in QC. Missing trace counts and intervals have separate flags. The QC CSV records selection and window scope. Region IDs are local.
- The waveform and QC use finite samples for RMS. Missing samples break the waveform. The maximum finite float32 value remains finite on import.

Run `python test_integrity.py` alongside the three existing browser scripts on a local server at port 8173. The new script tests canvas pixels, ambiguous byte order, mapped and unmapped SU exports, a binary timing conflict, an explicit override, QC CSV and numerical limits.

**Operating limits.** Bare NumPy arrays do not preserve survey headers. These checks use synthetic data. Validate field data and exported headers independently before operational use.

## New in 0.4

Press **W** or click **Wiggle** for a vertical section. Choose one of eight display styles, including positive, negative and two-tone variable area, classic ink and density overlays. Adjust swing, minimum spacing, line width, fill and zero lines in the sidebar. Zoom in to reveal traces skipped at wider scales. Time slices use density.

Click the gradient swatch for 22 palette choices including a custom ramp. Map colors are independent. Choose **Theme** for 14 workspace themes. Preferences are saved in this browser.

Run `python test_appearance.py http://127.0.0.1:8173/` with Playwright and Chromium against a local server on port 8173.

## New in 0.3

[Read the comparative review, evidence and limitations](REVIEW.md).

- **Survey scan** displays loaded geometry, repeat counts, coverage, selected coordinate units and text-header CRS clues. Scan other signed 32-bit inline/crossline byte locations before applying them. Applying a mapping clears the reference and prediction layer. A SEG-Y export writes mapped IL and XL into the standard words. A fixed-length conflict is flagged in QC and original trace words remain inspectable.
- **Index whole file** appears for eligible windowed fixed-record files and 3D arrays. For SEG-Y or SU verify stacked geometry first. An in-memory index supports up to three million traces. The scan can read most of the file. Closing the dialog cancels it. Choose a fully populated rectangle within the displayed memory budget. The region is a new dataset with local trace numbers. Use Change region to reuse the index. Save edits, picks and exports before changing windows. Reopen the original file to rebuild an index after closing the app.
- **Compare** loads a second SEG-Y, SU, ZGY, RSF, Parquet or NPY that fits memory. Confirm registration first. Use the same header mapping for both stacked SEG-Y files. Stacked files align by bin. A 3D array follows ascending grid positions. Unstructured inputs use trace order. Swipe, blend or subtract in Section. Metrics compare the selected samples of current A and unprocessed B. Exports and the trace plot still use A. No automatic spatial or temporal resampling is performed.
- **Horizons** manages up to 12 named layers. Pick on a vertical Section with Shift-click or Pick. Use Esc to stop and Ctrl/Cmd+Z for pick undo. Fill between seeds uses displayed order, so do not fill across unrelated traces. Optional snapping searches a symmetric sample gate. Map the active layer or inspect projected guides on intersecting slices. Save and reload via the Horizons CSV controls. The simple Lines & picks CSV is a separate single-layer format.
- **Display** controls approximate constant-velocity depth in vertical sections, wiggle spacing and swing, and scaled PNG redraws. Depth assumes two-way time and does not alter samples. On shot gathers choose Velocity for a two-point linear or hyperbolic fit using header offset. Confirm distance units before measuring.

## Start with a survey

Choose Open file or drop SEG-Y, SU, ZGY, RSF, Parquet, NPY, NPZ, BIN, RAW or a Seis3D cache. The demo is synthetic. No survey upload is required. Cache locally uses browser storage which can be evicted and is accessible to scripts on the same origin. For confidential surveys use an isolated, trusted local installation.

- **Open SEG-Y** appears for .sgy and .segy files. Skip uses the sidebar import mode and automatic decoding. Close cancels. Check the text header and sampled trace values before loading. Estimated trace positions assume fixed-length records. Override revision, endianness, encoding, sample count, interval or first trace byte if the binary header is unreliable. Byte positions start at 1. The standard first trace starts at 3601 without extended text. Setting a sample count forces fixed-length records.
- **3D volume** requires unique inline/crossline pairs, at least two values on each axis, uniform records and timing, and at least 25% occupancy within the loaded data. Coordinates use index spacing. Auto mode treats ambiguous shot records conservatively. For a known stacked volume choose **3D stacked volume** to override shot indicators including sort code 5. Verify the signed 32-bit inline and crossline words (defaults 189 and 193) against the survey documentation. Rev 0 has no standard pair. Use Survey scan to check repeated bins.
- **Display modes** include intersecting slices, exterior block, linked sections and GPU volume. Click a linked slice to reposition all views. Drag to orbit, Shift-drag to pan, scroll to zoom. Home resets. Arrow keys step the active section. In 3D use Shift or Alt with arrows to step crosslines or samples.
- **GPU preview** uses WebGL2, quantized amplitude, linear interpolation and 192 ray steps. Maximum 48 million grid samples and device texture limits apply. It can miss thin events. Inspect amplitudes on sections. Use intersecting slices on unsupported hardware.
- **Section** includes shot gathers with sorting, playback, moveout, early mute, F–K fan filtering and a linear Radon preview. Verify velocity, offset units, polarity and regular spacing. These are exploratory operators without stretch compensation. Random lines use inline and crossline vertices. Shift-click a vertical section to pick. First-break picks use a simple peak-relative threshold.
- **Filtering** uses up to three inclusive ranges. All traces, table, map, QC and subset exports follow the selection. 3D and named gathers retain full geometry. A click on a map point, trace row or section opens its waveform and synchronizes available survey indices. Overlapping points may obscure one another.
- **Headers** presents original text and binary fields plus trace bytes. Edit headers defines a 1-based custom field with signed, unsigned or floating type and multiplier. Replacement writes a raw value across selected traces in memory. Undo retains eight edits. Changes can affect adjacent standard fields if the definition overlaps them. Original files are untouched.
- **Map** includes scaled header coordinates, midpoint, azimuth, offset, amplitude measurements and bin occupancy. Header fold is byte 33. Occupancy counts whole-window inline/crossline pairs. Grid QC counts selected points in origin-aligned XY cells. Check coordinate units first. GeoJSON requires geographic coordinates in arc seconds or decimal degrees and assumes WGS84. No datum transformation.
- **Processing** recomputes from original samples across the loaded window. Toggle with B. RMS, AGC, DC removal, power gain, FFT filters, phase and analytic signal attributes are available. FFT cutoffs are abrupt and may ring. The Spectrum panel provides normalized Hann spectra, mean spectrum, spectrogram and F–K preview for up to 256 uniformly spaced traces in selection order. QC statistics refer to originals.
- **ML overlay** uses a thresholded co-registered array on density sections and GPU volumes. Match the exact shape and orientation. A 2D mask follows file trace order. A 3D mask follows ascending inline, crossline and sample order. Values in GPU mode are clipped to 0–1. There is no automatic registration.
- **QC** inspects dead or nonfinite traces, unusual peaks, timing, repeated bins, zero source coordinates and gaps in the observed grid. Results are screening flags. Print to PDF or download CSV. Inspect selects flagged traces.
- **Export** writes selected sample and trace ranges to NPY or a new fixed-length SEG-Y rev 1 copy with IBM or IEEE float32 samples. SEG-Y uses big-endian byte order for array inputs and source endianness for SEG-Y and SU, standard trace headers and new text/binary headers. Original extended metadata is omitted. Choose an interval and a start delay representable by the time scalar on each trace. Exported amplitudes reflect active processing. Reopen outputs to verify them.
- **Cache** stores decoded samples, trace bytes and survey metadata. Export a portable SHA-256 checked .s3dc v1 snapshot to move the current window between machines. This includes current headers and original samples. It excludes the source file, display state, picks, masks and processing. The checksum detects damage and does not authenticate a file. Open only trusted inputs.

## Reader boundaries

SEG-Y rev 0/1 and conventional 2.0/2.1 layouts with standard 240-byte headers, known text block count or a −1 count with a terminating `((SEG: EndText))` stanza within the 16 MiB header limit, no extra trace headers or trailers. Sample formats 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 15 and 16 are decoded into float32. SU uses fixed trace length with inferred byte order and IEEE float32. Check inference against known traces.

Larger surveys open as bounded windows of up to 300,000 traces or approximately 192 MB decoded including a header allowance. Reading, caches, exports, rendering and processing can require additional memory. Eligible SEG-Y windows render in 3D. Coverage and uniqueness apply only to the current window. Next, Previous and Start retain the import settings. Use Index whole file for a specific region. Variable-length indexing scans header offsets for missing binary sample counts on non-fixed records, nonintegral record counts and unflagged rev 1+ files under 300 MB. Scans stop at two million traces. Some variable or corrupt layouts are rejected. Record delays are applied for uniform timing. Mixed timing uses sample indices in sections. Variable lengths are padded with blanks. Only the loaded window is checked.

NumPy must be real numeric f4/f8 or 1, 2 or 4 byte integer data shaped [trace, sample] or [inline, crossline, sample]. NPZ supports stored or deflated NPY members up to 192 MB uncompressed. Raw arrays require explicit shape and dtype. A portable cache always reopens as a snapshot.

Section overview textures reduce cells by absolute peak. Magnify to inspect original samples. The display is designed for desktop use. This build does not implement a disk-backed arbitrary-axis 3D tile engine, full GIS, general multi-record SEG-D, CST, commercial activation or a signed installer.

## Desktop and local arrays

For local browser use, run `python desktop.py --browser` from a checkout with Python 3.12. It serves only application assets at http://127.0.0.1:8173/. For a desktop window install pywebview and its OS dependencies, then run `python desktop.py`. The optional Windows build script produces an unsigned standalone executable with PyInstaller. The Windows build has not been tested. Alternatively install the web app from the browser menu over HTTPS.

The optional Python helper converts trusted local arrays to float32 NPY. Install only the needed Python packages. This tool reads datasets into memory. For MATLAB v7.3 inspect HDF5 dimension order and transpose if needed. ONNX requires a trusted model with one float32 input and 2D or 3D output after optional squeeze. Preprocessing and calibration are the user's responsibility.

```sh
python -m pip install numpy h5py zarr scipy safetensors onnxruntime
python arrays.py survey.h5 survey.npy --key amplitude --axes 1,2,0
python arrays.py cube.zarr cube.npy
python arrays.py input.npy prediction.npy --model model.onnx --squeeze
```

## Testing and deployment

Run `python desktop.py --serve` and in another terminal run `python -m pip install numpy playwright`, `python -m playwright install chromium` then `python test_viewer.py` and `python test_interpret.py`. The suite uses synthetic fixtures. To test a deployment supply its URL as the first argument.

Under Settings → Pages → Build and deployment select **Deploy from a branch**, then choose main or any branch containing all viewer files, select **/ (root)** and save. Pushes to the selected branch publish automatically. This leaves the repository default branch unchanged.
