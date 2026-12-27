# Seis3D 0.9.0 audit

Reviewed the SEG-Y import, header probe, geometry mapping, selection and full-file QC, processing worker, display state and export paths from amham2018/Seis3D at d5280dcb914d70ab3ab4ff7315957efa053d1b70. The review focused on sample integrity, trace identity, numerical behavior and the browser workflow. The Windows executable, third-party codec internals and proprietary field layouts remain unverified.

## Findings and changes

| Priority | Finding | Change and evidence |
| --- | --- | --- |
| High | Variable records with zero trace sample count used the binary count for indexing but the longest trace for decoding. Header bytes could enter the amplitude array. | Use the same binary fallback during decode, plots, QC and reporting. The regression includes a two-sample trace before a four-sample trace. Its padding stays missing. |
| High | A missing binary count blocked files with usable per-trace counts. | Probe the first count and scan non-fixed records. Stop on an unresolved count. Fixed records require a verified count. |
| High | Unsupported 24-bit and 64-bit integers and unknown extended text counts prevented import. | Decode four additional formats, recognize the standard big/little byte-order marker, search bounded text blocks for EndText, and detect encoding per block. Test both byte orders, extremes and an unterminated header. |
| Medium | Neighbor comparisons could cross nonconsecutive source IDs in extracted regions. High peaks alone cannot distinguish spikes from arrivals. | Check source continuity. Flag exact adjacent live repeats of at least 16 samples, and isolated samples above eight times RMS and four times every immediate neighbor on finite live traces of at least eight samples. Inspect these flags in context. |
| Medium | A single gate RMS hid trace variation. A generic processed label obscured the exported measurement. | Add gate limits, a per-trace CSV with source IDs, exception selection and an output label in the workbench and SEG-Y text. QC stays on original samples. |
| Medium | Subtracting cumulative energies after a strong impulse can erase weaker windows. Geometry changes can invalidate spatial results. | Merge partial windows without cumulative subtraction, combine population variance using centered moments, and discard semblance on grid remapping. Include a regression with a 1e18 impulse. |

## Validation

Use Python, Chromium and Playwright with the dependencies in the README. Start `python desktop.py --serve` on port 8173. Run each `test_*.py` as a script. Run `python validate_field.py FOLDER` using the three pinned public files linked in the README. Keep survey data outside the source tree.

- The 11 existing browser scripts cover reader and export round trips, timing and header conflicts, multi-window scans, planned grids, boundary and CRS conversion, interpretation, delivery formats, offline loading and rendering.
- The new `test_attributes.py` exercises the open dialog, malformed headers, missing counts, gate CSV and selection, spike and duplicate findings, all five new attributes against NumPy and a SEG-Y export read by segyio. It checks the ASCII output card in the file bytes and verifies the interval, bin headers and samples independently.
- A separate numerical sweep compared 410,800 outputs with direct calculations for lengths 1 through 39, every valid radius, four traces and periodically missing samples.
- Field validation compared every decoded sample and per-trace RMS for F3 (414 × 75), Viking (480 × 600) and the Bruges F3 array (2,500 × 463). F3 retained 414 length conflicts. Viking retained 480 length conflicts after the documented fixed-record override. On Viking, a crest-only trial flagged 206 traces. Requiring isolation reduced the spike count to zero. This observation does not establish sensitivity on other surveys.

## Operational limits

- Float32 storage rounds some integers and IEEE64 inputs. Values beyond float32 range become missing. The SEG-Y writer produces a new revision 1 subset and omits extended metadata. Keep originals.
- The reader assumes standard 240-byte trace headers. Extra trace headers, trailer records, pair-swapped byte order and format 4 are unsupported. Automatic variable indexing has a two-million-record cap. Large files whose size happens to match a fixed stride may need independent layout verification.
- Attribute generation requires uniform lengths and timing and covers one loaded window. Worker buffers add memory beyond the decoded input. A missing line cannot always be inferred from the observed grid. Verify the survey plan before interpreting spatial attributes.
- Gate limits screen the selection. Whole-file scans retain their own full-trace criteria. Blank data, intentional mutes, repeated gathers, coherent noise and acquisition geometry require interpretation. Neither the QC counts nor the sample surveys establish acceptance for a client delivery.
