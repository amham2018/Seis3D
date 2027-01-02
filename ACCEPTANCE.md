# Seis3D 3.1 import, navigation and acquisition acceptance

The first milestone checks whether a reviewer can load the supported surveys, inspect trace identity, geometry, sampling and units, and compare evidence across datasets before processing. The checks use synthetic surveys and named public reference files. They cannot certify a separate field delivery, an arbitrary vendor implementation or an interpretation.

## Dense map benchmark for 3.1

With the dependencies below, run `python benchmark_fold.py` separately from acceptance. It generates 300,009 temporary SU records and uses Chromium on loopback. The final nine records repeat the first nine source positions. Cell sizes of 30, 3 and 1 produce 10,000, 100,000 and 300,000 occupied cells. Each case cancels after progress, checks the prior selection, restarts and verifies cell navigation and IDs. The final extraction must reproduce traces 1 and 300001 and their first samples.

Record CPU, Chromium version and concurrent workload. Compare the same fixture and browser across revisions. Time includes the restart through availability of CSV controls. Cancellation measures the click through the next animation frame. It does not time worker memory reclamation. RSS sums Python and descendants at roughly 50 ms intervals and can double count shared memory or miss short peaks. Baseline follows cancellation. Retained RSS is sampled after navigation and a 500 ms pause with the map still open. Timing and memory are observations, with no hardware-independent thresholds. This one-row synthetic test does not cover arbitrary field distributions, CSV export costs or 3D regional reads.

## Acquisition checks for 3.0

Run the complete suite below. The acquisition workflow requires source identity and sample agreement across file windows for shot, CDP and signed offset searches (`test_gather_search.py`), line disambiguation (`test_shot_lines.py`), scaled receiver pairs (`test_receiver.py`), azimuth sectors (`test_sector.py`) and linked fold maps (`test_fold.py`).

`test_fold_scan.py` builds big-endian SEG-Y and little-endian SU with 300,009 records each. NumPy supplies matching trace IDs and sector counts. Decimal floor division with explicit rounding supplies the expected grid indices. Require two excluded records, total fold 300,007 and midpoint cell (−3, 4) containing IDs 2, 300000, 300001 and 300009 in that order. Its absolute offset range is 0–90 with three occupied sectors. Verify exported scope, extracted samples, selection preservation after cancellation or capacity failures and return to the original window offline.

These fixtures exercise known linear geometry and fixed records. A shared CDP number alone cannot establish a physical midpoint. Validate field header conventions independently. Sparse synthetic cells do not establish memory requirements for dense production grids.

## Tested inputs

| Input | Demonstrated workflow | Boundaries and reference checks |
| --- | --- | --- |
| SEG-Y 2D and 3D | Both byte orders, revision 0, 1, 2.0 and 2.1 examples, ASCII and EBCDIC, fixed and variable records, grid or line mapping, windows, regional reads | Standard 240-byte trace headers. Independent Python byte layouts and NumPy samples. Tests cover examples of codes 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 15 and 16. Coverage varies by revision and encoding. |
| SEG-Y and SU prestack | Shot and CDP gathers, line-qualified identifiers, channel and signed-offset sorting, repeated positions, matching across windows | Check the header dictionary. Stack inference is provisional. The gather tests compare original record IDs even when the same shot ID recurs on multiple lines. |
| SU sections and grids | Big- and little-endian fixed-length IEEE float32, signed line and position words, explicit 3D mapping and SEG-Y subset export | Ambiguous byte order requires a choice. SU words at bytes 189 and 193 can contain floating-point sampling fields. Verify them before mapping. |
| ZGY volumes | Full-resolution time and depth grids, signed integer and float samples, ZFP, SI conversion, control points and partial coverage | OpenZGY supplies independent arrays. No shot headers or stack status are inferred from a cube. Older VCS and revision 1 layouts are unsupported. |
| Python NPY | C-order and bounded Fortran-order line and cube, signed survey increments, time or depth sidecar, cropped grid, paired ZIP export and reimport | NumPy compares every output sample of the paired fixtures. A bare array provides indices. A matching filename and shape cannot confirm registration. |
| NPZ and raw binary | Stored and deflated archive member selection, prediction overlay, big-endian signed int16 raw section with dimensions | NPZ members have a 192 MB uncompressed limit. Supply raw dtype and shape. A wrong shape with the correct total byte count may pass. |
| Madagascar RSF and Parquet | Inline and detached float32 RSF, Parquet trace rows with optional bin columns, uniform timing and regional reads | Compare conversion against NumPy and PyArrow. Parquet requires equal sample list lengths. RSF horizontal axes are indices. |

For any format, compare source, loaded and selected counts under **Survey info**. Pin the evidence under **Project**. Check vertical domain, step, start, line words, units, CRS hints and warnings. Linked waveforms show original source IDs. Trace number inputs use local positions. Cross-check them with **Export → Trace map**. Confirm the actual bin pairs and sample positions before combining surveys. A rectangular shape or equal metadata ranges alone cannot establish correspondence.

## Run the acceptance checks

Use a clean checkout, Python 3.11 or newer and a Chromium executable called `chromium` on PATH. The reference environment used Linux x86-64, Python 3.12.14 and Chromium 156.0.8078.79. Install the test packages in an isolated environment. These are the versions used in the reference run.

```sh
python -m pip install numpy==2.3.5 playwright==1.62.0 segyio==1.9.16 pyarrow==27.0.0 pyproj==3.8.0 pyzgy==0.1.1 zfpy==1.0.1.post0 psutil==7.2.2 shapely==2.2.0 openvds==3.4.9
```

Obtain the [three public field fixtures](README.md#reproduce-the-public-data-check) in a directory outside this checkout. Use their original names. The runner checks SHA-256 before launching each field case. Supply a **new** output directory outside the checkout. Its parent must exist.

```sh
python acceptance.py --fields ../field-fixtures --output ../seis3d-results
```

The runner starts an isolated loopback server using the desktop application's file allowlist. It runs each top-level `test_*.py` in a fresh Python process and runs the three field cases separately. It requires the 89 baseline scripts even if one has been deleted. The timeout is 300 seconds per script by default. Use `--timeout 600` for a slower machine. A missing script, fixture, dependency, checksum mismatch, failed assertion, timeout or changed application asset prevents a passing result. The process returns zero only on success.

Keep the output private. Each log may include local paths, survey metadata or error details. The runner updates `report.json` after each check, including the runtime versions, application hashes, elapsed wall time and results. The report begins with `passed` set to false. If psutil is available, `peak_tree_mib` samples the combined resident memory of the test process and its descendants roughly every 250 ms. Shared pages may be counted multiple times and brief peaks missed. This is a diagnostic for the browser and test harness together.

## Scientific checks and limits

- For both public SEG-Y extracts, segyio provides decoded traces, timing and raw header words. The comparison applies coordinate scalars independently, treating zero as unity. For the F3 Python cube, NumPy provides the reference. Each case requires exact agreement with the float32 samples and checks every trace RMS against a float64 calculation with relative tolerance `1e-10`.
- F3 declares 462 samples in trace headers for a 75-sample extract. Viking declares 1500 for a 600-sample extract. The Viking case explicitly accepts the fixture's fixed layout and checks that all 480 length conflicts and angular coordinate warnings remain visible. Never generalize this override to another file.
- The attribute test checks window RMS, mean absolute amplitude, energy, population standard deviation and local semblance against NumPy. It verifies linked gate inspection and reopens a SEG-Y output in segyio. Planned-grid and boundary tests independently reconstruct coverage and compare missing and excluded bins.
- Working samples use float32. The viewer caps decoded windows at 300,000 traces or approximately 192 MB including a header allowance. Browser memory also includes graphics, indices, exports and processing buffers. A full-file scan reads the original records separately. Variable record indexing stops at two million records and rectangular indexing at three million. Extra SEG-Y trace headers, trailers and pair-swapped words remain unsupported.
- Optional checks are separate from the core runner. With `python desktop.py --serve` running, use `python validate_zgy.py FOLDER` for the [five Equinor ZGY volumes](https://github.com/equinor/pyzgy/tree/ca7b54fbde97b6c52514bb113eb7832f432dc361/test_data) plus Viking, `python benchmark_zgy.py` for storage gaps and `python benchmark_scan.py` for a 131,072-trace SEG-Y scan with 4096 samples per trace. Allow at least 2.18 GB of temporary storage for the SEG-Y benchmark.

### Saved view checks in 1.2

Run `python test_views.py` with the viewer on localhost port 8173. It indexes a NumPy survey offline, saves a regional cursor and checks the restored source number and amplitude against array storage order. It checks rejection of a different survey, changed sample data, axis changes, a missing cell and an edited cursor. It also exercises keyboard access, camera restore, narrow screens and clearing malformed storage.

### Linked 2D checks in 1.3

Run `python test_line_geometry.py` against localhost port 8173. After an offline reload, synthetic SEG-Y and SU exercise interleaved lines, repeated and absent positions, mixed coordinate units, coincident sources, slider keys and mobile width. An indexed line extracted from 300,008 traces checks the selected original record against NumPy and the trace-map CSV.

### Linked navigation in 2.0

Run `python test_scene.py` on localhost port 8173. Chromium loads a NumPy depth cube with descending inline labels offline. An independent orthographic ray calculation intersects three physical planes and orders hits by depth. It checks source identity, sample and amplitude across five camera angles. Additional checks cover corner cells, transparent samples, orbit gestures and trace-plot handoff. `test_linked.py` checks a sparse SEG-Y time grid. `test_views.py` picks a regional sample after restoring a saved camera on a narrow viewport. `test_line_geometry.py` verifies 2D navigation independently of the volume grid.

### Receiver gathers in 2.1

Run `python test_receiver.py` against localhost port 8173. The offline Chromium test compares scaled NumPy receiver pairs and stable signed-offset sorting with loaded and whole-file results on 300,005-record big-endian SEG-Y and little-endian SU files. It checks repeated coordinates across lines, near misses, invalid units, zero components, exclusions, mobile width and original record IDs in trace-map CSV. It verifies that the selection label survives wrapping across SEG-Y textual header cards.

### Acquisition sector checks in 2.2

Run `python test_sector.py` against localhost port 8173. After offline reload, the test compares grid azimuth and distance to NumPy in big-endian SEG-Y and little-endian SU. It checks the signed line filter, absolute offset, half-open sectors across north, scalar conventions, coordinate exclusions, original IDs, keyboard and mobile selection, and summed midpoint fold in CSV.

### Linked fold checks in 2.3

Run `python test_fold.py` and `python test_receiver.py` against localhost port 8173. Independent Python Decimal calculations verify scaled midpoint bins, negative indices, bounds and centers in SEG-Y and SU. Chromium checks coverage counts, excluded locations, CSV membership, grouped markers, keyboard and mobile access, filtered selection and original trace order after extraction across file windows.

## Workstation setup for 3.2

Run `python test_setup.py` with the local desktop server on port 8173. A disposable Chromium profile verifies the manifest, removes a cached icon, checks offline failure and online repair, and reopens the manifest launch URL offline. Installation events are simulated. Verify native installation separately in Windows Edge or Chrome.

## Desktop workspace for 3.3

Run `python test_desktop.py` against the local server on port 8173. The browser demo exercises seven menus, six displays, pointer and keyboard commands, sample-gate access, trace identity, spectrum selection, unchanged picks, divider resizing, offline reload and widths from 390 to 1600 pixels. Set SEIS3D_LOG_DIR to a local output directory to capture the demo workflow. Desktop shortcuts and native right-click behavior can vary by browser and platform.

## Survey inspector for 3.4

Run `python test_precision.py` with the local desktop server on port 8173. The synthetic demo checks the 4 ms step, nearest coordinate, endpoints, invalid input, gain, custom vertical scale, reset, wiggle shortcuts, clip settings and narrow layouts. The clip field check does not establish hardware GPU acceleration.

## Regional access for 3.5

Run `python test_region.py` with the local server on port 8173. Offline Chromium reads ordered and deterministically shuffled synthetic SEG-Y files of 300,009 records each. A NumPy inverse permutation supplies 100,000 expected source IDs per extract. Check all inline and crossline labels and four float samples per trace, missing bins, blank limits, cancellation before and during reads, and reopening after dismissal. The worker reads spans up to 8 MiB or one larger record and splits at gaps over 64 KiB.

Reported seconds cover the button click through a loaded 3D dataset. RSS in MiB sums Python and descendant processes, sampled about every 50 ms, and can double-count shared pages or miss peaks. Cancellation measures the click through the next animation frame. Results for four-sample traces cannot predict performance on longer production traces.

## 4.0.0 focused gate check

Run `python test_gate_stream.py http://127.0.0.1:8173/` against a local workstation server with Chromium, Playwright, psutil and NumPy. The test reloads offline, indexes 300,009 synthetic fixed-length SEG-Y records and cancels three scans before comparing all CSV rows with NumPy. For samples 16–19 and inclusive limits 1.5–4.5, expect 300,006 within limits, one below, one above and one empty. Six samples are omitted.

One Chromium 156 run on an Intel Xeon Platinum 8573C took 1.42 s to index and 0.92 s to scan with sampled peak process tree RSS below 1,186 MiB during those operations. These measurements exclude CSV export and depend on browser, file layout and hardware. They do not establish throughput for other formats or the maximum trace count.

## 4.1.0 focused spectral check

Run `python test_spectral.py http://127.0.0.1:8173/` with the local workstation server. The offline Chromium test compares a 30 Hz tone, a rejected 45 Hz tone, seeded noise with a gap and a silent trace with NumPy FFT across a 256-output tile boundary. Require identical missing masks and tolerance of 1e-5 relative or 1e-6 absolute. Check the active output in NPY and the finite subset in SEG-Y with segyio. The ASCII output label is checked directly in the first 3,200 bytes.

## 4.2.0 spectral phase

The same spectral test now checks exported phase against a circularly shifted NumPy FFT and a 25 Hz cosine with an initial phase of 179.9°. Require less than 0.01° wrapped error, identical missing masks and correct raw and phase cursor units. Cases cover polarity reversal, gain scaling, weak coefficients, silence, DC and a gap at the start of the second output tile.

## 4.3.0 interface

Run `python test_interface.py http://127.0.0.1:8173/` on the local workstation server. Chromium goes offline after startup. Check preview and Escape, drag and maximize with a pending parameter, saved settings after reload, defaults, gate QC and the 8,568 traces included by inline limits 1020–1070. Verify the main forms fit 390 and 1024 px widths at 16 px with spacious controls. Browser testing does not establish native Windows behavior.

## Exchange readers for 4.4

Run `python test_exchange.py` against the local server on port 8173. Use the browser test environment with h5py, SciPy, `zarr>=2.18,<3` and `numcodecs<0.16` in an isolated environment. Include the OpenVDS SDK's SEGYImport on PATH for the optional two-brick VDS case (tested with 3.4.9). Check for the OpenVDS pass line before reporting that case. The tests generate temporary synthetic files and compare the browser's samples with NumPy references. Python dependencies are for testing only. The web readers run offline in a worker. Field compatibility still needs independent vendor examples.

## Desktop layout for 4.5

Run `python test_workspace.py` against the local app server. Check pane widths, keyboard access, saved state, offline reload and narrow window transitions. The test activates the installed title bar CSS in Chromium. Native caption buttons, window dragging and Windows scaling require an installed device check.

## Structural slopes for 4.6

Run `python test_slope.py` with the local server. It checks the offline worker and both output directions on the demo, then measures errors on analytic planar signals against a 0.1 samples/bin median absolute error limit. Check the tile seam, gaps, constant and periodic traces, missing neighbors and grid edges. Wall time includes UI work and depends on the device.

## Desktop workspaces for 4.7

Run `python test_layouts.py` against the local server. Verify four layouts, retained slice positions, rail visibility, responsive controls from 390 to 2048 pixels, offline reload, canceled previews and keyboard command search. Check native Windows scaling separately.

## WebGPU window RMS for 4.8

Run `python test_compute.py` against the local app server. This test requests a software Vulkan adapter in a disposable Chromium process for synthetic data only. The test flags are not browser setup instructions for workstation users. The script checks an offline reload, CPU and SwiftShader output, repeated execution, cancellation, numeric fallback and a NumPy reference across a partial final tile. A missing software adapter fails this test. Record physical hardware and timings separately before making speed claims.

## Original-file RMS for 4.9

Run `python test_stream_rms.py` against the local server. Offline Chromium uses a browser-private file handle in place of the native picker. The test checks 300,600 NPY traces with NumPy (rtol 1e−5, atol 1e−6), source order, missing values, cancellation, existing data protection and bounded writes. Separate decoder cases cover fixed SEG-Y, little-endian SU and conflicting lengths. Check native picker permissions, free space and platform-specific storage limits on the target device.

## 4.10.0 · RMS grid round trip

Run `python test_rms_grid.py` and `python test_stream_rms.py` against the local server. The first checks signed line increments and depths after reopening two synthetic big-endian arrays offline. NumPy compares selected rows using five-sample windows with missing centers retained (rtol 1e−5, atol 1e−6). Aggregate process-tree RSS sampled every 50 ms includes Python and browser processes, can double-count shared pages and can miss short peaks. The second checks signed SEG-Y and SU grid reconstruction, scaled delays and rejection of offset, timing and bin conflicts in the decoder. Native save dialogs and field surveys still require separate checks.

## 4.11.0 · Inline groups

Run `python test_inline_window.py` and `python test_numpy_axes.py` against the local server. Verify an offline 601 × 501 × 48 synthetic volume splits into 300 and 301 complete rows. Compare six traces, including a missing sample, to NumPy exactly. Check descending inline labels, depth, source IDs, navigation from a partial row and restoration of trace mode. The axis test also covers planned-grid QC and indexed extraction.

## 4.12.0 · Inline cursor continuity

Run `python test_inline_window.py` and `python test_linked.py`. The offline inline test checks exact jumps across groups, off-grid rejection, adjacent boundary selection, opposite signs of both line steps, time and depth coordinates, missing amplitude, source identity and trace-mode fallback. The linked test covers a sparse SEG-Y grid. Native Windows and hardware GPU checks remain separate.

## 4.13.0 · Window navigation with horizon picks

Run `python test_inline_window.py` and `python test_interpret.py`. Verify that staying, escaping and requesting CSV preserve the cursor, source offset, horizon values and undo depth. Check the three CSV rows against known source trace, IL, XL, sample and time values. Confirm the previous group only loads after explicit discard, then return and import both layers. The browser cannot confirm whether the user retained a download.

## 4.14.0 · RMS valid-sample threshold

Run `python test_stream_rms.py` and `python test_compute.py` against the local server. For 80% coverage, compare the cropped eight samples of 300,600 synthetic traces to Float64 NumPy (rtol 1e−5, atol 0). Require identical interactive and streamed CPU values and masks on the first 300,000 traces. Fixtures include adjacent gaps, a Float32 maximum spike and 1e−30 near decoder boundaries. For 100% coverage, check software WebGPU against CPU across two tiles and NumPy at the boundary (rtol 1e−5, atol 1e−6). Verify truncated trace ends, missing centers, cancellation and CPU fallback. These checks do not measure hardware acceleration.

## 4.15.0 · Semblance coverage

Run `python test_semblance.py` and `python test_attributes.py` against the local server. The offline test compares thresholds 2, 8 and 9 on 524 reverse-ordered SEG-Y traces × 96 samples to independent double-precision NumPy convolution (rtol 1e−6, atol 1e−7). Eight equal traces and one polarity reversal give 49/81. Check missing bins, nonfinite sample gaps, zero energy, corners, invalid thresholds, cursor counts and A/B switching. This synthetic fixture exercises loaded grid boundaries. Field surveys and automatic read margins outside a selected region remain unverified.

## 4.16.0 · Semblance gate coverage

Run `python test_semblance.py`, `python test_attributes.py` and `python test_stream_rms.py`. Compare sparse SEG-Y results at 0%, 40%, 41% and 100% to independent double-precision NumPy convolution (rtol 1e−6, atol 1e−7). Check staggered gaps, missing centers, zero energy, end truncation and spatial rejection. Verify a depth NPY with an all-missing trace reports nine occupied bins and zero complete samples in its neighborhood. Confirm the separate RMS threshold and export still work.

## 4.17.0 · NPY inline group boundaries

Run `python test_margins.py` and `python test_semblance.py`. The offline synthetic big-endian NPY has 1,200 descending inlines × 501 descending crosslines × 12 samples. For the first, second and final row of each group, compare all samples to full-survey Float64 NumPy neighborhoods (rtol 1e−6, atol 1e−7). Verify true survey edges, both sides of each internal boundary, gaps, logical source IDs, result length, the group-only option and the limit on extra decoded samples. The limit excludes the original volume, result and runtime overhead.

## 4.18.0 · Inline slope across groups

Run `python test_slope_margins.py` and `python test_slope.py`. Compare eight boundary traces in each of two 300,600-trace annotated NPY fixtures with NumPy Pearson correlations and parabolic interpolation (rtol 1e−5, atol 1e−6). Verify both signs of inline numbering, descending crosslines, depth and time, trace identity, missing data, survey ends and short gates. Compare a two-row middle group to a full four-row calculation, including the mask when adjoining rows are unavailable.

The offline workbench check compares RMS AGC and both spatial attributes with direct NumPy gates at 1e-6 relative or absolute tolerance respectively. It also checks an ordered synthetic line, row edges, missing samples, zero energy and layer switching.

## 4.29.0 · Adjacent inline provenance

Run `python test_margins.py` on the 4.17 fixture. Verify exact adjacent source IDs on both sides of the middle group, excluded and survey-edge labels, cursor coverage and the downloaded QC record. Compare all 12,024 discontinuity samples on the two middle-group boundaries with Float64 residual energy divided by total energy at 60% completeness. Require matching blank masks and absolute error at most 1e−6. Run `python test_slope_margins.py` to check inline slope.

## 4.30.0 · Structural image scale

Run `python test_structure_scale.py` and `python test_result.py`. Decode each keyed PNG in Chromium. Require exact agreement with all visible canvas pixels above the footer. Check fixed endpoints, the gray missing swatch, reversed grayscale with 165% gain, scale metadata and a 2× redraw. Layer A must retain layer B statistics without supplying a layer B display record.

## 4.31.0 · PNG export preview

Run `python test_image_export.py` and `python test_structure_scale.py`. Match the PNG header dimensions to the displayed estimate at native resolution, 1×, 2× and 3×. Verify optional key height, RGBA estimates, restoration after redraw, the 32 MP rejection at 4× and recovery at a smaller scale. Check dialog width in both themes at 1200 and 1440 pixels.

## 4.32.0 · Processing method browser

Run `python test_method_browser.py`. Check all 20 methods, keyword search, empty results, keyboard selection without processing, gain limit retention, editor width and visible actions at 1024, 1200 and 1440 pixels. Verify the Output dropdown remains accessible at 800 pixels. Run `test_frequency.py` and `test_workbench.py` to check spectral, AGC and structural workflows.

## 4.33.0 · Local processing presets

Run `python test_presets.py` offline after initial page caching. Save and recall all 20 methods across reload. Verify duplicate rejection, incompatible sampling and geometry, fresh line confirmation, explicit Apply, deletion and malformed storage handling. Compare the recalled seven-sample RMS AGC result to NumPy with relative tolerance 1e−6. Check `test_method_browser.py` and `test_workbench.py` for navigation and processing regressions.

## 4.34.0 · Portable processing presets

Run `python test_preset_transfer.py` and `python test_presets.py`. Check export and restore of all 20 methods after offline reload. Compare the full settings records. Verify cancel, case-insensitive conflicts, capacity at 31 of 32 entries, unknown keys, invalid gain and oversized input. Check that import preserves the active editor and starts no processing. Repeat the independent NumPy AGC comparison after restore.

## 4.35.0 · Saved survey views

Run `test_section_views.py`, `test_views.py` and `test_project.py` against the local server. The synthetic grid check restores all three section orientations offline after reload, compares the selected amplitude and display settings, excludes wiggle saves and rejects a changed sample. The regional view and project checks cover existing 3D slots and project snapshots. This verifies the loaded region only.

## 4.36.0 · Indexed region recall

Run `test_region_recall.py` with the local server. Two extractions from a 601 × 500 × 8 NumPy grid must remain distinguishable offline after reload. Check the four copied limits, unchanged source after cancellation, rejection of a different extract, and the first sample of each region against NumPy. Use `test_numpy_axes.py` for descending axis entry and `test_views.py` and `test_section_views.py` for view restoration.

## 4.37.0 · Protect picks on indexed region changes

Run `test_region_picks.py` offline after initial launch. Verify that Stay here and Escape preserve both layers, undo depth, cursor and region. Check three CSV records against synthetic bin and sample positions including sample zero on a hidden layer. Switch regions, reopen the original bounds and reimport the picks. Companion checks are `test_region_recall.py` and `test_inline_window.py`.

## 4.38.0 · Portable horizon backup

Run `test_horizon_backup.py` against the local server. Check an offline regional round trip after reload and a 2D line. Compare hidden and active layers, colors and trace/sample pairs including sample zero. Reject a different region, changed amplitude, duplicate picks and invalid JSON without changing current picks. Cancel a valid preview and check the existing interpretation. Companion checks cover CSV exchange and saved view identity.

## 4.39.0 · Selective horizon recovery

Run `test_layer_merge.py` and `test_horizon_backup.py`. The offline selection check covers keyboard focus, cancellation, case-insensitive name conflicts, an over-capacity selection and recovery into the last available slot. Compare the active layer and undo history before and after adding a hidden layer with a pick at sample zero.

## 4.40.0 · Linked amplitude review

Run `test_gate_display.py` in Chromium. Compare 18 bin/gate combinations against independent NumPy RMS at relative tolerance 1e-6, including both ends. Verify incomplete gates, missing bins, sample-only 2D input, locator keyboard movement and section navigation. The dock rounds RMS to five significant figures. Use `test_linked.py`, `test_scene.py`, `test_gate_span.py`, `test_workspace.py` and `test_toolbar.py` for adjacent behavior. The map computes on CPU. These tests do not establish GPU throughput or field accuracy.

## 4.41.0 · Tiled gate maps

Run `test_gate_tiles.py` with the local viewer URL and Chromium. It checks offline operation and the inspector at 1200 and 1440 CSS pixels in both themes. The 25,200-bin synthetic grid has 1,001 samples per trace, one missing bin and one nonfinite gate. Compare RMS, peak magnitude and mean absolute amplitude with NumPy at survey edges and on both sides of every full-gate tile seam, then repeat at a clipped endpoint. Require absolute error ≤ 1e-6 for normalized inputs. Check cancellation, gate replacement and leaving the linked display. The test reports CPU computation and elapsed times, output array bytes, sampled process-tree RSS and WebGL renderer. RSS includes browser and test overhead. The renderer does not compute the maps.

## 4.42.0 · Gate map archive

Run `test_gate_export.py` against the viewer URL. The offline Chromium test reads each download with Python ZIP checks and `numpy.load(allow_pickle=False)`. Use a descending-label depth grid with an absent bin, a nonfinite sample, a clipped gate and a trace filter. Check source trace alignment, axis order, all three maps at relative tolerance 1e-6, status codes, original and processed buffers, timing and sample-only units. Reject stale review state, conflicting lengths and reopening exported maps as traces. Use `test_numpy_pair.py` to check the shared ZIP writer and `test_gate_tiles.py` for adjacent gate behavior.

## 4.43.0 · Gate map comparison

Run `test_gate_compare.py` against the viewer URL. In offline Chromium, compare the active synthetic grid with a matching Seis3D export and a NumPy reference with two amplitude perturbations and two invalid bins. Require zero differences for the unchanged archive. For each attribute, compare displayed mean, RMS and maximum absolute difference with independent NumPy reductions over the 22,174 complete pairs at relative tolerance 5e-5 for five significant figures. Verify peak labels, signed cursor values, gap navigation and return to linked sections. Reject shifted labels, wrong shape, incompatible timing, gate or processing, invalid status, empty overlap, damaged data and stale results. Inspect light and dark at 1200 and 1440 CSS pixels. Use `test_gate_export.py` and `test_gate_tiles.py` for adjacent checks.

## 4.44.0 · Survey review

Run `test_review_desk.py` against the viewer URL in Chromium. After an offline reload, check independent bin and sample positions in all four panes, divider dragging, camera selection, section enlargement, the narrow fallback, view restoration and startup preferences. Check snapping to displayed traces in wiggle mode and full bin resolution in overlay mode. Search and pin methods, then verify the AGC and 3D discontinuity editors open without running processing. Set `SEIS3D_LOG_DIR` to an existing output directory for synthetic screenshots in both themes. Use `test_wiggle.py` for polarity and gaps, `test_scene.py` for single-scene ray picks and `test_gate_display.py` for gate QC.

## 4.45.0 · Pelican Delta

Run `test_delta.py` with the base viewer URL. On a desktop Chromium profile, verify 44,559,936 finite samples, four targets, 37.5 m coordinates, trace order, the channel contrast and the first arrival at the 95 m seabed on IL 1116, XL 2000. The direct 34 Hz Ricker comparison allows 0.017 absolute amplitude for noise and bed interference. Compare a complete trace before and after offline regeneration and check the compact preference and cancellation. The runner uses `#nordbank` for earlier fixtures and the default route for the demo and shell checks. App startup requires a browser with workers and deflate decompression for Pelican Delta. These tests do not validate field amplitudes or fault interpretation.

## 4.46.0 · Analytic signal

Run `test_analytic.py` against the viewer URL. Check the preview offline in both themes at 1200 × 760 and 1440 × 900. Compare 2D and 3D worker results with an independent two-sided NumPy Hilbert multiplier. Require identical missing masks and ≤0.00002 absolute error in quadrature, envelope, wrapped degrees and Hz. Fixtures cover a 93.75 Hz tone sampled at 250 Hz, gapped chirp, dead trace, Nyquist alternation, weak envelope, isolated samples and short runs. Check the keyed PNG download, QC units, fixed scale, floor and comparison with the original. Use `test_presets.py` for floor persistence, `test_filter.py` for the shared filter response and `test_structure_scale.py` for fixed structural color and export checks.

## 4.47.0 · Whole-trace batches

Run `test_analytic.py` with the default viewer URL. Check progress, pause, resume and cancel offline on Pelican Delta. Verify that an interrupted replacement preserves the previous layer, cursor, clip and source array. The 2D phase line ends with a single trace in its second batch. The 3D frequency cube crosses two boundaries inside inlines. Compare every sample and missing mask to the NumPy reference, including gaps on either side of each boundary, with the 4.46.0 tolerances. Verify the 2 MiB buffer, larger single-trace exception and QC JSON. Use `test_filter.py` and `test_workbench.py` on the compact demo to check the shared worker path.

## 4.48.0 · Three-trace preview and line batches

Run `test_line_batches.py` with the viewer URL. Check an offline reload of Pelican Delta, both themes at 1200 × 760 and 1440 × 900, preview navigation, progress and cancellation. On a 2,047-trace NumPy line and a reverse-order SEG-Y grid of 19 × 243 bins with four holes, compare both attributes at every loaded sample with a NumPy residual-energy reference. Require equal missing masks and absolute error ≤0.000001. Check coverage, line ends, partial batches, original record order, preserving the previous layer after cancel, resuming from 2,046 positions and the QC JSON memory plan. Use `test_analytic.py` for the shared worker path.

## 4.49.0 · Tiled 3D semblance and discontinuity

Run `test_volume_batches.py` with the viewer URL. Verify the nine waveforms and sample controls offline at 1200 × 760 and 1440 × 900 in light and dark themes. The synthetic 49 × 50 × 256 SEG-Y fixture has reversed record order, four missing bins, gaps and zero-energy gates. Its four tiles meet between indices 42 and 43 in both directions. Require identical blank masks and ≤0.000001 absolute error against direct NumPy residual energy for every output sample. Check partial tiles, preview agreement, pause, resume, canceled replacement, display clip and QC JSON. Run `test_margins.py` on the compact demo to verify adjacent source rows in descending order. Use `test_analytic.py` and `test_line_batches.py` for shared worker checks.

## 4.50.0 · Gain control and window statistics

Run `test_window_batches.py` against the viewer URL. Check the independent trace cursor, gain plot, zoom, processor choice and cancellation offline at 1200 × 760 and 1440 × 900 in both themes. Compare every sample on a 2,049 × 256 synthetic line with direct NumPy gates for RMS AGC with a 2× limit and unlimited gain, RMS, mean absolute amplitude, energy and population standard deviation. Require identical missing masks and errors within 1e-7 absolute plus 1e-6 relative. Check the large early spike, missing centers, low coverage, zero energy, single-trace tail, gain counts, display clip and QC JSON. Use `test_compute.py` to check software WebGPU RMS, cancellation and CPU fallback.

## 4.51.0 · Spectral amplitude and phase

Run `test_spectral_batches.py` against the viewer URL. Reload Pelican Delta offline, check radius 17 at startup and the cost warning at 25. At radius 16, request 38 Hz and verify bin 5 (39.0625 Hz), the independent preview cursor and pause/cancel in both themes at 1200 × 760 and 1440 × 900.

For a 3 × 683 × 256 float32 cube, compare both outputs with direct NumPy complex projections on symmetric Hann gates. Require identical blank masks, amplitude within 1e-6 absolute plus 1e-7 relative and circular phase error below 0.001°. Verify gaps at zero-weight endpoints, weak coefficients, the one-trace tail, resume and cancellation preserving layer B. Check the JSON counts and frequencies, fixed phase scale and keyed PNG download. Use `test_frequency.py` and `test_spectral.py` for the existing 2D/3D FFT and export checks.

## 4.52.0 · Structural slope across tiles

Run `test_slope_tiles.py` against the viewer URL. Reload Pelican Delta offline at 1200 × 760 and 1440 × 900 in both themes. Check the trial lag, peak reset, gate bounds, cost warning, pause and cancellation. On a 51 × 53 × 224 cube with descending line labels, compare every output sample to direct NumPy Pearson correlations across four spatial tiles per direction. Require matching blanks and rejection counts, with 1e-6 absolute plus 1e-6 relative tolerance for finite values. Verify preview rounding, resume, cancellation preserving the previous layer and QC JSON. Run `test_slope.py` and `test_slope_margins.py` for known planes, gaps, missing bins, ambiguity, time blocks and adjacent file rows.

## 4.53.0 · Calibrated slope display

Run `test_slope_scale.py` against the viewer URL. Load known planes on time and depth axes, with non-unit line increments. Require −1, zero and +1 samples per bin within 1e-6, plus a missing strip. Check rendered section pixels, neutral zero, distinct blanks, search limits, narrowed range, locator refresh, native vertical shifts, A/B toggling and independent amplitude settings. Compare the QC counts with direct counts over the output and decode the actual 1× and 2× keyed PNGs. Inspect the fixed scale in both themes at 1200 × 760 and 1440 × 900. Use `test_structure_scale.py`, `test_image_export.py` and `test_result.py` for the shared display and report paths.

## 4.54.0 · CPU RMS gate map

Run `test_gain_map.py` with a viewer URL. Reload Pelican Delta offline and inspect the status and value maps at 1440 × 900 and 1200 × 760 in both themes. Then load 41 × 51 traces of 256 samples with descending line labels, gaps across the 2,048-trace batch boundary, quiet intervals, a spike and truncated end gates. For radius 3 and 75% coverage, compare Window RMS and RMS AGC at 2× and unlimited gain with independent direct NumPy gates. Require matching NaNs, relative tolerance 1e-6 and absolute tolerance 1e-7. Require exact packed classifications, totals, sorted slice values, statuses and source IDs. Check cancellation, A/B review, keyboard stepping and return to survey. This covers loaded CPU volumes.

## 4.55.0 · Window RMS engine checks

Run `test_rms_engine.py` with a viewer URL in Chromium with SwiftShader. Reload Pelican Delta offline. Pause after the first 455 traces, resume, check 171 tiles and 2,907 direct comparisons, then navigate from Result QC to the maximum sampled relative error. Check light and dark layouts at laptop and desktop widths. Cancel a repeat job and verify the previous result and gate mask are retained.

Load the generated descending SEG-Y grid with 2,088 traces, three missing bins, quiet intervals and gaps across both tile boundaries. Check all 534,528 samples against direct NumPy gates at 1e-5 relative and 1e-6 absolute tolerance, matching NaNs, packed statuses and counts. Verify source identities and the sample 88 NPZ in ascending bin order. Repeat with a 1e25 spike in the third tile. Require two discarded tiles, a complete CPU restart and equality to the float32 reference. Radius 65 must fall back before any GPU tile completes. This test exercises a software adapter.

## 4.56.0 · Diagnostics and import

Run `test_signal.py` with the Nordbank URL to check linked traces, injected findings, downloads and synthetic fixed-length SEG-D record selection, truncation and encodings 8036, 8038, 8058 and 8080. Ensure the OpenVDS 3.4.9 `SEGYImport` executable is on PATH for `test_vds_import.py`. It checks local conversion of uncompressed and ZIP data, including a ZIP case with a missing trace. These fixtures cover specific layouts only.

## 4.57.0 · Spectral band power

Run `test_band_power.py` with the viewer URL. Reload Pelican Delta offline and check map navigation, trace sorting, linked inspection, invalid bands and exports. Compare the CSV with a two-sided NumPy FFT to within 1e-8 percentage points, requiring identical exclusion masks. Time and depth fixtures exercise a 96-sample gate padded to 128, Nyquist, non-finite samples, constant traces and reversed grid axes.

The three checksum-verified field fixtures in `validate_field.py` also passed this comparison on the full loaded gate. F3 SEG-Y used 414 × 75 and Viking used 480 × 600 at 4 ms, both over 10–40 Hz. F3 NumPy used 2,500 × 463 over 0.04–0.16 cycles/sample. Maximum absolute error across 3,394 traces was below 4e-13 percentage points. Both SEG-Y cases reported fixed-length conflicts. Viking used the explicit 600-sample override despite a 1,500-sample trace header and had coordinates outside the declared angular range. The comparison checks arithmetic on these reads. Geometry, header intent and field acquisition quality remain unresolved.

## 4.58.0 · SEG-Y record review

Run `python test_record_review.py http://127.0.0.1:8173/#nordbank` against the local application. In offline Chromium the 96-trace IEEE fixtures in both byte orders must show 24 conflicts, 24 missing counts and 32 angular flags. Compare each original offset, count, coordinate word and angular flag using Python struct. Check the entire downloaded file byte for byte against a copy with only the count words replaced. Reopen it and require zero changes available, preserved angular flags and a working trace link.

With the three checksum-verified fixtures, run `python validate_field.py ../field-fixtures http://127.0.0.1:8173/#nordbank`. The following checks passed for this release.

| Input | Original count → binary count | Count words changed | Angular flags | Samples checked per export |
| --- | --- | ---: | ---: | ---: |
| F3 SEG-Y, Int16 | 462 → 75 | 414 | 0 | 31,050 |
| Viking SEG-Y, IBM float | 1,500 → 600 | 480 | 480 | 288,000 |

Both count-only copies matched the independent byte comparison. segyio reread the expected count on every trace and all original amplitudes. Separately, the standard regenerated revision 1 IEEE export preserved decoded samples and 14 selected header fields on both inputs. This checks the chosen fixed layouts. It does not establish the intended source record lengths or resolve Viking coordinates.

## 4.59.0 · Selective trace edits

Run `python test_header_copy.py http://127.0.0.1:8173/#nordbank`. Offline Chromium opens 96 traces in each byte order. Set the instrument gain constant at byte 121 to 36 on traces 10 through 3 in descending order. Set the initial gain at byte 123 to 17 on traces 1 and 2. Compare every byte in the downloaded file with a Python struct reference. Check reopening, undo, reversal to the original, protected overlaps, dynamic mappings, range limits and floating-point editing. The two values are test markers only.

The three-file `validate_field.py` command above repeats the selective copy on F3 and Viking. Both copies matched the byte reference, including untouched traces and original count conflicts. segyio independently checked both edited words on all 894 traces and all 319,050 decoded samples. The test does not establish correct gain settings, coordinate units or intended trace lengths. The same run checked the count-only and regenerated IEEE outputs. The original 128 MiB and 100,000-trace limits still apply. Larger files and revision 2 copies remain open.

## 4.60.0 · SPS station and channel reconciliation

Run `python test_sps_review.py http://127.0.0.1:8173/#nordbank` with the local server above. The Chromium test reloads offline. A Python fixture supplies 16 shots with 12 channels each, alternating receiver order, fractional point IDs and negative grid coordinates. It calculates independent midpoint counts in integer tenths of a metre for every 25 m bin from origin (0, 0). Bin indices round down. The test checks planned horizontal distances in metres and clockwise grid azimuths in degrees to absolute error below 1e-9. The default tolerance for station distances and absolute header offset versus SPS distance is 1 m.

* The clean case located 192 planned and recorded positions with no exceptions or changed bins. Wrong versions, feet and three-component channel increments were rejected.
* The defect case had 204 expanded channels and 192 recorded traces. Missing and duplicate stations and relations reduced usable planned positions to 154. One angular unit code reduced usable recorded positions to 191. Repeated recorded traces count toward file fold. The comparison matched every reference bin, including 30 changed bins out of 66, and produced 45 exception rows. Trace 1 has a possible receiver coordinate swap and a wrapped azimuth difference of −180°. Record 1002 lacks channel 3.
* Map and table selection, missing trace handling, the JSON report and the trace link were exercised in the browser. The linked map selected five rows at E 200, N 2275. Both themes were checked at 1200 × 760 and 1440 × 900. A map cell smaller than a pixel requires the bin table for selection.

The separate F3 and Viking export checks above have no paired SPS records. They cannot validate acquisition matching. Confirm CRS, header conventions, field record uniqueness and survey completeness independently. No vendor layout or real SPS survey has been certified.

## 4.61.0 · CMP velocity, residual statics, NMO and mean stack

Run `python test_cmp_flow.py http://127.0.0.1:8173/#nordbank` on the local server above. Chromium reloads offline and exercises both the reference gather and a separate NumPy-generated SEG-Y. Each contains five 27 Hz Ricker events, 41 signed offsets from −1000 to 1000 m, a 40 ms delay and 551 samples at 2 ms. The prescribed corrections range from −12 to 12 ms. The scan tests 1400 through 3000 m/s every 20 m/s.

For zero-offset time t in ms, sample the original at `tx − correction`, where `tx = sqrt(t² + (1000 × offset / velocity)²)`. Use one linear interpolation. Mute outside the input or when tx exceeds 1.5t at the default stretch limit. The output mean uses all remaining samples, with null for zero fold. For semblance, include time samples with at least three contributors and RMS above 0.001% of gather peak. Divide the sum of squared amplitude sums by the sum of live fold times summed squared amplitudes over ±6 samples. The centre must qualify. Insufficient energy can hide weak events, and varying fold can bias a peak.

At 480 ms both cases recovered 2200 m/s and fold 41. The maximum corrected arrival error was 0 ms within the ±20 ms search gate (limit 2 ms). All corrected values and missing positions matched NumPy with absolute tolerance 2e-7. Maximum absolute stack error was below 4e-15. The 0.9791 semblance readout agreed with the independent calculation to 1e-7 before rounding. All 551 fold values matched. The test checks a slower interactive pick, rejection of an invalid stretch and a silent peak, exact stack and fold replay, rejection of a modified stack and detection of a changed gather sample. Both themes were reviewed at 1200 × 760 and 1440 × 900.

The separate F3 and Viking export checks do not validate velocity analysis. This is synthetic single-CMP evidence. Field statics, multi-time velocity functions, line-wide processing, memory and throughput on target devices remain open.

## 4.62.0 · Project recovery and source identity

Run `python test_recovery.py http://127.0.0.1:8173/#nordbank` with the local server above. The test captures two same-named, same-size synthetic SEG-Y files with different units, byte order and inline ranges, then reloads offline. Both restored copies match the Python byte reference for 104 changed bytes across 96 traces. Undo restores each entire original header array. A renamed file matches. A one-byte sample mutation, a different shot-line mapping, a modified checkpoint and a correctly checksummed edit to a protected byte are blocked. The test also checks a source spanning two read blocks. Both themes were reviewed at 1200 × 760 and 1440 × 900.

For a reproducible source fingerprint, partition consecutive whole records into blocks of `floor(4194304 / stride)` records. Include the 3600-byte file header in the first block. Hash each block with SHA-256 and encode the ordered lowercase hexadecimal digests as an array. Hash compact UTF-8 JSON of `[fileSize, stride, digests]` with SHA-256. The file name is independent of this check. A separate checksum covers the checkpoint. Neither proves who created the file.

The three-fixture `validate_field.py` command also captures F3 and Viking together, reloads, opens both originals in reverse order, restores byte 121 on traces 3–10, saves copies and checks undo. Both copies matched independent Python byte references. segyio verified the changed gain words and all 319,050 decoded amplitudes across 894 traces. This preserves existing record length conflicts and Viking coordinate flags. Project-wide processing, interpretation and large-file recovery remain open.

## 4.63.0 · Fault stick geometry and recovery

Run `python test_fault_sticks.py http://127.0.0.1:8173/#nordbank` and `python test_review_desk.py http://127.0.0.1:8173/#nordbank` with the local server above. On synthetic Pelican Delta, vertex 3 linked to inline 1116, crossline 2107, sample 266 and source trace 37344. The adjacent stick linked to trace 37687. Both themes were reviewed at 1200 × 760 and 1440 × 900.

The independent Python fixture writes a reverse-order 12 × 32 SEG-Y grid. A 100 ms delay, 2 ms interval and peaks at samples 50 and 62 put the events at 200 and 224 ms. The test checks the peaks, repeated picks on a trace, native coordinates and source IDs. The crossline segment between samples 48 and 76 intersects inline 808 at sample 62. Offline reload, verified replacement, undo and re-export preserved both sticks. A changed name in the backup and a one-byte change in a source amplitude both blocked replacement.

The three-fixture `validate_field.py` check passed again, including the F3 and Viking export and recovery comparisons above. These field excerpts test data handling. Fault interpretation was checked on synthetic grids only.

## 4.64.0 · Vertical well timing, polarity and trace identity

Run `python test_well_tie.py http://127.0.0.1:8173/#nordbank` against the local server. See the README for generating the editable example. For each layer, the two-way increment in milliseconds is `2000 × thickness_m / Vp_m_s`. Impedance is `Vp_m_s × density_g_cc / 1000` in MRayl. At a boundary use `(Z_below − Z_above) / (Z_below + Z_above)`. The zero-phase Ricker event is evaluated at the fractional arrival, with a cutoff at six Gaussian scale lengths. A positive shift evaluates the synthetic earlier in model time at each observed sample. Scan signed Pearson r at whole-sample steps using the same observed gate. Curves without usable variation have no score.

The independent NumPy fixture uses six explicit arrivals starting at 300.5 ms. A 2 ms trace with a 100 ms delay includes a planted 12 ms shift and reversed polarity. The browser matched interface times to 1e−10 ms, reflection coefficients and aligned synthetic amplitudes to 1e−12 absolute, and all 41 signed correlations to 1e−7 absolute. The largest magnitude occurred at +12 ms with r below −0.999999999. Reversal restored r above 0.999999999. The 470 ms pick opened trace 121 at sample 185. Invalid depths and Nyquist frequency blocked modeling.

Pelican Delta linked trace 42513 at sample 301 and retained the model on crossline 2141. The adjacent zero-shift correlation fell from 0.6858 to 0.4867. Both themes were reviewed at 1200 × 760 and 1440 × 900. The separate fault-stick and three-fixture field checks ran again. F3 and Viking check SEG-Y handling only. No field well or calibrated wavelet was used.

## Professional workflow benchmarks

Status at 4.64.0 uses the named workflows as acceptance targets. A partial result covers only the listed evidence. The product names identify workflows and imply no vendor certification. The focused checks for this entry covered synthetic well ties, fault sticks, linked trace navigation, offline operation and public sample and export comparisons.

| Workflow | Status | Evidence and open acceptance criteria |
| --- | --- | --- |
| SeiSee · Header editing and copies | Partial | The bounded edit and export workflow passed the 4.58.0 and 4.59.0 comparisons above. Large surveys, extended headers and broader field layouts remain open. |
| Landmark · Project recovery | Partial | `test_project.py` checks metadata. `test_recovery.py` and `validate_field.py` verify source identity, multi-survey header recovery and undo. Require larger surveys and integrated processing and interpretation recovery. |
| ProMAX · Processing flow | Partial | `test_cmp_flow.py` recovered the known velocity, applied signed residuals, matched NMO and stack and replayed one CMP. Verify multi-time picks, field statics and a multi-gather flow. |
| Omega · Imaging and scale | Partial | `test_volume_batches.py` and `test_rms_engine.py` cover tiled attributes and restart. Require reference migration accuracy, memory ceilings, throughput and recovery on target hardware. |
| VISTA · Acquisition QC | Partial | `test_fold.py`, `test_receiver.py` and `test_fold_scan.py` exercise header geometry. `test_sps_review.py` matched synthetic SPS 2.1 geometry and planted defects above. Verify a paired field survey, larger spreads, other units and multicomponent records. |
| Petrel · Interpretation | Partial | `test_interpret.py`, `test_section_views.py` and `test_workspace.py` cover picks, navigation and layout. `test_fault_sticks.py` adds ordered sticks and crossing checks. `test_well_tie.py` checks a vertical well and linked navigation. Field fault interpretation, surfaces, field well ties and unified project reopen remain open. |
