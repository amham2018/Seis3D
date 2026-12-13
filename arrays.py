"""Convert a local numerical dataset or run a trusted single-input ONNX model."""
import argparse
from pathlib import Path
import numpy as np

def read(path, key):
    ext = path.suffix.lower()
    if ext == ".npy":
        return np.load(path, allow_pickle=False, mmap_mode="r")
    if ext == ".npz":
        with np.load(path, allow_pickle=False) as data:
            return data[key]
    if ext in (".h5", ".hdf5", ".mat"):
        import h5py
        if ext == ".mat" and not h5py.is_hdf5(path):
            from scipy.io import loadmat
            return loadmat(path, variable_names=[key])[key]
        with h5py.File(path) as f:
            return f[key][...]
    if ext == ".zarr":
        import zarr
        data = zarr.open(str(path), mode="r")
        return np.asarray(data[key] if key else data)
    if ext == ".safetensors":
        from safetensors import safe_open
        with safe_open(str(path), framework="numpy") as f:
            return f.get_tensor(key)
    raise ValueError("Unsupported array container")

def convert(args):
    x = read(args.source, args.key)
    if args.axes:
        x = np.transpose(x, tuple(map(int, args.axes.split(","))))
    if not np.issubdtype(x.dtype, np.number) or np.iscomplexobj(x):
        raise ValueError("Use real numeric values")
    if args.model:
        import onnxruntime as ort
        session = ort.InferenceSession(str(args.model), providers=["CPUExecutionProvider"])
        name, = session.get_inputs()
        x = session.run(None, {name.name: np.asarray(x, dtype=np.float32)})[args.output_index]
    if args.squeeze:
        x = np.squeeze(x)
    if x.ndim not in (2, 3):
        raise ValueError("Expected 2D or 3D output. Select a dataset or squeeze singleton dimensions.")
    data = np.ascontiguousarray(x, dtype="<f4")
    if args.destination.suffix.lower() != ".npy":
        raise ValueError("Specify an .npy output")
    with args.destination.open("xb") as dest:
        np.save(dest, data, allow_pickle=False)
    print(data.shape, data.dtype, args.destination)

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("destination", type=Path)
    p.add_argument("--key", default="")
    p.add_argument("--axes", help="Permutation e.g. 1,2,0")
    p.add_argument("--model", type=Path)
    p.add_argument("--output-index", type=int, default=0)
    p.add_argument("--squeeze", action="store_true")
    convert(p.parse_args())
