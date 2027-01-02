"""Requires OpenVDS 3.4.9 with SEGYImport on PATH."""
import json
from pathlib import Path
import struct
import subprocess
import tempfile

import numpy as np
from vds_import import convert

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    expected = (np.arange(256)[:,None]*100 + np.arange(128)).reshape(16,16,128)
    for method, gap in [('None',False),('Zip',False),('Zip',True)]:
        run = root/(method+str(gap))
        run.mkdir()
        source = run/'input.sgy'
        header = bytearray(b'C01 SYNTHETIC'.ljust(3200)+bytes(400))
        for k,v in [(3216,2000),(3220,128),(3224,5),(3228,4),(3500,256),(3502,1)]:
            struct.pack_into('>H',header,k,v)
        for j in range(256):
            if gap and j == 17:
                continue
            trace = bytearray(240)
            for k,v in [(0,j+1),(180,100+j//16),(184,200+j%16),(188,100+j//16),(192,200+j%16)]:
                struct.pack_into('>i',trace,k,v)
            struct.pack_into('>HH',trace,114,128,2000)
            header.extend(trace+expected[j//16,j%16].astype('>f').tobytes())
        source.write_bytes(header)
        subprocess.run(['SEGYImport','--vdsfile',str(run/'input.vds'),'--compression-method',method,
                        str(source)],check=True,capture_output=True)
        report = convert(run/'input.vds',run/'converted')
        axes = json.loads((run/'converted/survey.npy.json').read_text())
        assert axes['vertical']==[0,2,'ms'] and axes['inline']==[100,1] and axes['crossline']==[200,1]
        truth = expected.astype(float)
        if gap:
            truth[1,1] = np.nan
        np.testing.assert_array_equal(np.load(run/'converted/survey.npy'),truth)
        assert report['masked_traces']==int(gap) and report['nonfinite_samples_including_mask']==128*int(gap)
        print(method, 'gap',gap,'passed')
