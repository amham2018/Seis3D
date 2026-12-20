#!/bin/bash
# Run in the repo with Zig 0.13 and ZFP 1.0.1 sources.
set -eu
zig cc -target wasm32-wasi -mexec-model=reactor -O3 -I"$ZFP/include" -Wl,--export=buffer -Wl,--export=decode -Wl,--strip-all codecs/read.c "$ZFP"/src/{bitstream,zfp,decode*}.c -o zfp.wasm
