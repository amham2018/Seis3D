"""Create a Seis3D array and per-trace evidence from a trusted local deliverable."""
import argparse
import csv
import json
import math
from pathlib import Path
import shlex
import tempfile
import numpy as np


def traces(path, meta):
    ext = path.suffix.lower()
    if ext == ".zgy":
        from openzgy.api import ZgyReader
        with ZgyReader(str(path)) as z:
            ni, nx, ns = map(int, z.size)
            meta.update(shape=[ni, nx, ns], order="inline, crossline, sample",
                        start=list(z.annotstart), step=list(z.annotinc),
                        corners=z.corners, horizontal_unit=z.hunitname,
                        vertical_unit=z.zunitname, domain=str(z.zunitdim),
                        origin=z.zstart, interval=z.zinc, storage=str(z.datatype))
            block = max(1, min(nx, 8388608 // (4*ns)))
            for i in range(ni):
                for j in range(0, nx, block):
                    a = np.empty((1, min(block, nx-j), ns), np.float32)
                    z.read((i, j, 0), a)
                    for k, row in enumerate(a[0]):
                        yield (*z.indexToAnnot((i, j+k)), row)
        return
    if ext == ".parquet":
        import pyarrow.parquet as pq
        f = pq.ParquetFile(path)
        names = f.schema_arrow.names
        if names.count("samples") != 1:
            raise ValueError("Expected one list column named samples")
        columns = [key for key in ("samples", "inline", "crossline", "ns") if key in names]
        meta.update(rows=f.metadata.num_rows,order="file row, sample", columns=names)
        for batch in f.iter_batches(batch_size=256, columns=columns):
            for r in batch.to_pylist():
                row = r["samples"]
                if not isinstance(row, list) or not row or None in row:
                    raise ValueError("Expected a nonempty sample list without nulls")
                if "ns" in r and r["ns"] != len(row):
                    raise ValueError("ns conflicts with sample list")
                coords = [r.get(k) for k in ("inline", "crossline")]
                if any(v is not None and type(v) is not int for v in coords):
                    raise ValueError("Use integer inline and crossline columns")
                yield *coords, np.asarray(row)
        return
    if ext == ".rsf":
        if path.stat().st_size > 2**20:
            raise ValueError("Expected a detached RSF text header")
        words = shlex.split(path.read_text(), comments=True)
        h = dict(w.split("=", 1) for w in words if "=" in w)
        if any(k.startswith("n") and k[1:].isdigit() and int(k[1:])>3 and int(v)!=1 for k,v in h.items()):
            raise ValueError("Only 2D or 3D RSF is supported")
        dtype = {"native_float":"=f4","xdr_float":">f4"}.get(h.get("data_format"))
        if not dtype or int(h.get("esize",4))!=4:
            raise ValueError("Expected native_float or xdr_float with esize=4")
        payload = (path.parent/h["in"]).resolve()
        if payload.parent != path.parent.resolve() or not payload.is_file():
            raise ValueError("Keep the detached binary in the header directory")
        shape = tuple(int(h[k]) for k in ("n3","n2","n1") if k in h)
        if not {"n1","n2"} <= h.keys() or min(shape)<1 or payload.stat().st_size!=4*math.prod(shape):
            raise ValueError("RSF dimensions and payload length must match")
        a = np.memmap(payload,dtype=dtype,mode="r",shape=shape)
        meta.update(axes={k:v for k,v in h.items() if k.rstrip("123") in ("n","o","d","unit","label")},
                    order="RSF slowest axis first, n1 samples")
    elif ext == ".npy":
        a = np.load(path, mmap_mode="r", allow_pickle=False)
        meta.update(order="array order, last axis samples")
    else:
        raise ValueError("Use .zgy, .rsf, .parquet or .npy")
    if a.ndim not in (2,3) or min(a.shape)<1:
        raise ValueError("Expected a nonempty line or cube")
    meta["shape"] = list(a.shape)
    for index in np.ndindex(a.shape[:-1]):
        yield None, None, a[index]


def convert(path, destination, probability=False):
    if destination.exists():
        raise FileExistsError(destination)
    meta = dict(source=path.name, bytes=path.stat().st_size, probability=probability,
                precision="float32", scope="All input traces in storage order")
    # Keep incomplete results separate until the final trace has been checked.
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        work = Path(tmp)
        n = ns = invalid = outside = dead = 0
        with (work/"traces.csv").open("w",newline="") as stream:
            out = csv.writer(stream)
            out.writerow(["Trace","Inline","Crossline","Finite","Nonfinite","RMS","Peak","Dead","Outside_0_1" if probability else "Range_check_disabled"])
            for il,xl,row in traces(path,meta):
                if row.ndim!=1 or row.dtype.kind not in "iuf" or not row.size:
                    raise ValueError(f"Expected numeric trace at row {n+1}")
                if not n:
                    ns = len(row)
                    if "shape" not in meta:
                        meta["shape"] = [meta["rows"], ns]
                    shape = meta["shape"]
                    data = np.lib.format.open_memmap(work/"samples.npy",mode="w+",dtype="<f4",shape=tuple(shape))
                    flat = data.reshape(-1,ns)
                if len(row)!=ns:
                    raise ValueError(f"Variable sample count at trace {n+1}")
                with np.errstate(over="raise"):
                    flat[n] = row
                x = flat[n].astype(float)
                y = x[np.isfinite(x)]
                peak = np.max(np.abs(y)) if y.size else None
                rms = np.sqrt(np.mean(y*y)) if y.size else None
                bad = int(np.count_nonzero((y<0)|(y>1))) if probability else None
                invalid += ns-y.size
                outside += bad or 0
                dead += int(peak==0)
                n += 1
                out.writerow([n,il,xl,y.size,ns-y.size,rms,peak,int(peak==0),bad])
        if not n or n!=len(flat):
            raise ValueError("Empty or incomplete input")
        data.flush()
        del flat,data
        meta.update(traces=n, nonfinite=invalid, dead=dead, outside_probability=outside if probability else None)
        (work/"metadata.json").write_text(json.dumps(meta,indent=2,default=float,allow_nan=False))
        work.rename(destination)


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("source",type=Path)
    p.add_argument("destination",type=Path,help="New output directory")
    p.add_argument("--probability",action="store_true",help="Check finite AI predictions against [0,1]")
    args=p.parse_args()
    convert(args.source,args.destination,args.probability)
