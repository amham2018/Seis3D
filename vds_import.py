"""Decode a local OpenVDS cube in bounded chunks for Seis3D."""
import argparse
import json
import math
from pathlib import Path
import shutil
import tempfile

import numpy as np
import openvds as vds


def axis(layout, i, size):
    first, last = layout.getDimensionMin(i), layout.getDimensionMax(i)
    step = (last - first) / (size - 1)
    if not math.isfinite(first) or not math.isfinite(step) or not step:
        raise ValueError('Missing or invalid axis coordinates')
    if i:
        if abs(round(first)-first) > 1e-5 or abs(round(step)-step) > 1e-6:
            raise ValueError('Inline and crossline coordinates must be integers')
        return [round(first), round(step)]
    unit = layout.getDimensionUnit(0).lower()
    if step < 0 or unit not in ('ms', 's', 'm'):
        raise ValueError('Expected increasing vertical axis in ms, s or m')
    if unit == 's':
        return [1000*first, 1000*step, 'ms']
    return [first, step, unit]


def decode(handle, root):
    layout = vds.getLayout(handle)
    if layout.getDimensionality() != 3:
        raise ValueError('Expected a 3D VDS')
    dims = [layout.getDimensionName(i).lower() for i in range(3)]
    if dims[0] not in ('sample', 'time', 'depth') or dims[1:] != ['crossline','inline']:
        raise ValueError(f'Unsupported dimension order {dims}')
    ns, nx, ny = shape = [layout.getDimensionNumSamples(i) for i in range(3)]
    if min(shape) < 2 or ns > 2**22:
        raise ValueError('Need at least two points per axis and at most 4194304 samples per trace')
    axes = dict(schema='seis3d.axes.v1', shape=shape[::-1], inline=axis(layout,2,ny),
                crossline=axis(layout,1,nx), vertical=axis(layout,0,ns))
    channels = [layout.getChannelName(i) for i in range(layout.getChannelCount())]
    if channels[0].lower() != 'amplitude' or layout.getChannelComponents(0) != vds.VolumeDataComponents.Components_1:
        raise ValueError('Channel zero must be scalar Amplitude')
    mask = channels.index('Trace') if 'Trace' in channels else None
    if mask is not None and layout.getChannelMapping(mask) != vds.VolumeDataMapping.PerTrace:
        raise ValueError('Unrecognized Trace mask')
    if shutil.disk_usage(root).free < ns*nx*ny*4 + 65536:
        raise OSError('Not enough space for decoded cube')
    access = vds.getAccessManager(handle)

    def read(channel, y, x, stop, depth):
        req = access.requestVolumeSubset(min=(0,x,y), max=(depth,stop,y+1),
                                         channel=channel, **(
                                             {'replacementNoValue': float('nan')}
                                             if layout.isChannelUseNoValue(channel) else {}))
        if not req.waitForCompletion():
            raise OSError(f'VDS read failed at inline index {y}, crossline index {x}')
        return np.array(req.data, dtype='<f4', copy=True).reshape(stop-x,depth)

    out = np.lib.format.open_memmap(root/'survey.npy',mode='w+',dtype='<f4',shape=(ny,nx,ns))
    stride = max(1, 2**22 // ns)
    absent = invalid = dead = 0
    peak = 0.
    for y in range(ny):
        for x in range(0,nx,stride):
            stop = min(x+stride,nx)
            data = read(0,y,x,stop,ns)
            if mask is not None:
                status = read(mask,y,x,stop,1).ravel()
                missing = ~np.isfinite(status) | (status == 0)
                absent += int(missing.sum())
                data[missing] = np.nan
            finite = np.isfinite(data)
            invalid += int(data.size - finite.sum())
            dead += int((data == 0).all(axis=1).sum())
            if finite.any():
                peak = max(peak,float(np.abs(data[finite]).max()))
            out[y,x:stop] = data
    out.flush()
    del out
    (root/'survey.npy.json').write_text(json.dumps(axes,indent=2))
    return dict(axes=axes,channels=channels,trace_mask_applied=mask is not None,
                masked_traces=absent if mask is not None else None,
                zero_traces=dead,nonfinite_samples_including_mask=invalid,
                finite_absolute_peak=peak)


def convert(source, destination):
    source = Path(source).resolve(strict=True)
    destination = Path(destination).absolute()
    if not source.is_file() or destination.exists():
        raise ValueError('Use one local file and a new output directory')
    with tempfile.TemporaryDirectory(dir=destination.parent) as temp:
        root = Path(temp)/'decoded'
        root.mkdir()
        handle = vds.open(str(source),'')
        try:
            report = decode(handle,root)
        finally:
            vds.close(handle)
        report['source'] = source.name
        (root/'qc.json').write_text(json.dumps(report,indent=2))
        root.rename(destination)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('destination')
    args = parser.parse_args()
    print(json.dumps(convert(args.source,args.destination),indent=2))
