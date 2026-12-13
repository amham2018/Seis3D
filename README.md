# Seis3D 0.2 · Survey workstation

[Open the viewer](https://amham2018.github.io/Seis3D/) · [Deployment settings](https://github.com/amham2018/Seis3D/settings/pages) · [Proprietary evaluation license](LICENSE.txt)

This public repository contains proprietary software. All rights reserved. Check the license before using it. Survey files are read in your browser. Keep originals and verify header definitions, timing, axes and exported samples against a known reference before using results operationally.

## Start with a survey

Choose Open file or drop SEG-Y, SU, NPY, NPZ, BIN, RAW or a Seis3D cache. The demo is synthetic. No survey upload is required. Cache locally uses browser storage which can be evicted and is accessible to scripts on the same origin. For confidential surveys use an isolated, trusted local installation.

- **3D volume** requires a complete loaded dataset with unique inline/crossline pairs at bytes 189/193, at least two values on each axis and 25% occupancy or more. Coordinates use index spacing. Auto mode treats ambiguous shot records conservatively. Verify acquisition type. Set Import mode before reopening a confirmed stacked grid. Sorting code 5 and explicit shot mode stay 2D.
- **Display modes** include intersecting slices, exterior block, linked sections and GPU volume. Click a linked slice to reposition all views. Drag to orbit, Shift-drag to pan, scroll to zoom. Home resets. Arrow keys step the active section. In 3D use Shift or Alt with arrows to step crosslines or samples.
- **GPU preview** uses WebGL2, quantized amplitude, linear interpolation and 192 ray steps. Maximum 48 million grid samples and device texture limits apply. It can miss thin events. Inspect amplitudes on sections. Use intersecting slices on unsupported hardware.
- **Section** includes shot gathers with sorting, playback, moveout, early mute, F–K fan filtering and a linear Radon preview. Verify velocity, offset units, polarity and regular spacing. These are exploratory operators without stretch compensation. Random lines use inline and crossline vertices. Shift-click a vertical section to pick. First-break picks use a simple peak-relative threshold.
- **Filtering** uses up to three inclusive ranges. All traces, table, map, QC and subset exports follow the selection. 3D and named gathers retain full geometry. A click on a map point, trace row or section opens its waveform and synchronizes available survey indices. Overlapping points may obscure one another.
- **Headers** presents original text and binary fields plus trace bytes. Edit headers defines a 1-based custom field with signed, unsigned or floating type and multiplier. Replacement writes a raw value across selected traces in memory. Undo retains eight edits. Changes can affect adjacent standard fields if the definition overlaps them. Original files are untouched.
- **Map** includes scaled header coordinates, midpoint, azimuth, offset, amplitude measurements and bin occupancy. Header fold is byte 33. Occupancy counts whole-window inline/crossline pairs. Grid QC counts selected points in origin-aligned XY cells. Check coordinate units first. GeoJSON requires geographic coordinates in arc seconds or decimal degrees and assumes WGS84. No datum transformation.
- **Processing** recomputes from original samples across the loaded window. Toggle with B. RMS, AGC, DC removal, power gain, FFT filters, phase and analytic signal attributes are available. FFT cutoffs are abrupt and may ring. The Spectrum panel provides normalized Hann spectra, mean spectrum, spectrogram and F–K preview for up to 256 uniformly spaced traces in selection order. QC statistics refer to originals.
- **ML overlay** uses a thresholded co-registered array on density sections and GPU volumes. Match the exact shape and orientation. A 2D mask follows file trace order. A 3D mask follows ascending inline, crossline and sample order. Values in GPU mode are clipped to 0–1. There is no automatic registration.
- **QC** inspects dead or nonfinite traces, unusual peaks, timing, repeated bins, zero source coordinates and gaps in the observed grid. Results are screening flags. Print to PDF or download CSV. Inspect selects flagged traces.
- **Export** writes selected sample and trace ranges to NPY or a new fixed-length SEG-Y rev 1 copy with IBM or IEEE float32 samples. SEG-Y uses source endianness, standard trace headers and new text/binary headers. Original extended metadata is omitted. Choose an interval and whole-millisecond start delay. Exported amplitudes reflect active processing. Reopen outputs to verify them.
- **Cache** stores decoded samples, trace bytes and survey metadata. Export a portable SHA-256 checked .s3dc v1 snapshot to move the current window between machines. This includes current headers and original samples. It excludes the source file, display state, picks, masks and processing. The checksum detects damage and does not authenticate a file. Open only trusted inputs.

## Reader boundaries

SEG-Y rev 0/1 and conventional 2.0/2.1 layouts with standard 240-byte headers, known text block count, no extra trace headers or trailers. Sample formats 1, 2, 3, 5, 6, 8, 10, 11 and 16 are decoded into float32. SU uses fixed trace length with inferred byte order and IEEE float32. Check inference against known traces.

Larger surveys open as 2D windows of up to 300,000 traces or approximately 192 MB decoded including a header allowance. Reading, caches, exports, rendering and processing can require additional memory. Next, Previous and Start navigate the original file. Variable-length indexing scans header offsets for nonintegral record counts and unflagged rev 1+ files under 300 MB. Scans stop at two million traces. Some variable or corrupt layouts are rejected. Record delays are applied for uniform timing. Mixed timing uses sample indices in sections. Variable lengths are padded with blanks. Only the loaded window is checked.

NumPy must be C-contiguous real numeric f4/f8 or 1, 2 or 4 byte integer data shaped [trace, sample] or [inline, crossline, sample]. NPZ supports stored or deflated NPY members up to 192 MB uncompressed. Raw arrays require explicit shape and dtype. A portable cache always reopens as a snapshot.

Section overview textures reduce cells by absolute peak. Magnify to inspect original samples. The display is designed for desktop use. This build does not implement a disk-backed arbitrary-axis 3D tile engine, full GIS, SEG-D, CST, commercial activation or a signed installer.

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

Run `python desktop.py --serve` and in another terminal run `python -m pip install numpy playwright`, `python -m playwright install chromium` and `python test_viewer.py`. The suite uses synthetic fixtures. To test a deployment supply its URL as the first argument.

Under Settings → Pages → Build and deployment select **Deploy from a branch**, then choose main or any branch containing all viewer files, select **/ (root)** and save. Pushes to the selected branch publish automatically. This leaves the repository default branch unchanged.
