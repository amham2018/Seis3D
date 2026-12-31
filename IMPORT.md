# Optional batch workflow

Open ZGY, RSF, Parquet and NumPy files directly in Seis3D using Open file. See [supported layouts](README.md). The steps below are only for separate batch conversion and CSV generation.
For samples-last NumPy lines and cubes, use C order for windowed reads. Fortran order requires a complete load. Confirm the input order in Survey info.

## Local seismic deliverable checks

Use Python 3.11 or 3.12 in a virtual environment with enough local space for the decoded float32 volume and CSV. Run only on trusted local files. Install NumPy plus the applicable optional packages.

```
python -m pip install numpy
python -m pip install pyzgy==0.1.1 zfpy
python -m pip install pyarrow
python deliverable.py survey.zgy review_zgy
python deliverable.py line.rsf review_rsf
python deliverable.py traces.parquet review_table
python deliverable.py mask.npy review_ai --probability
```

Use a new output folder for each delivery. The script reads the whole input and writes samples.npy, metadata.json and traces.csv. Preserve the original and all three outputs together. RMS and absolute peak use finite float32 samples. Dead traces have at least one finite value and zero peak. Probability mode counts finite values outside [0,1]. No predictions are clipped. Float32 conversion can round high-precision inputs.

- ZGY uses OpenZGY through pyzgy. Level zero is decoded in storage order. Check the annotation increments, corners, vertical units and origin in metadata.json. Missing bricks or fill values need independent review. Verify compressed surveys against a reference reader.
- Detached Madagascar RSF supports native_float and xdr_float. Keep the payload in the same directory. The last axis of the output is n1. Confirm physical axis conventions before interpreting. No inline binary streams or separate trace headers are imported.
- Parquet expects one nonempty list of numeric samples per row in a column named samples. All rows must have equal lengths. Optional integer inline and crossline columns are copied to the CSV. Optional ns must match. The array keeps file order as a 2D trace collection, even for a 3D survey. No regridding or implicit geometry assumptions are applied.
- NumPy expects real 2D or 3D data with samples last. For AI overlays confirm identical trace order, spatial registration and sample grid. Probability range checks cannot measure accuracy.

Open samples.npy in Seis3D. The browser uses array indices and does not load the JSON or CSV automatically. Include source details in the review notes. Run QC and expand Client report. Download the HTML, open it locally, print to PDF and retain the QC CSV. The browser summary covers the current selection only. Use traces.csv for all converted source traces. Never infer full coverage from an individual window. Use original SEG-Y or SU files directly in Seis3D for trace-header checks.
