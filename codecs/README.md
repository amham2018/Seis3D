# Bundled reader builds

The app serves the committed artifacts locally. These instructions are for maintainers only. Run from the project root.

## ZFP

Use Zig 0.13.0 and LLNL ZFP 1.0.1 at f40868a6a1c190c802e7d8b5987064f044bf7812. Set ZFP to the absolute path of its source checkout and run `bash codecs/build.sh`. The WebAssembly reactor reads one float brick at a time. The wrapper checks the field dimensions and sample type against the ZGY header. It requires no filesystem or network imports.

## Parquet

Run `npm ci --prefix codecs` and then `codecs/node_modules/.bin/esbuild codecs/parquet.mjs --bundle --minify --global-name=Parquet --outfile=parquet.js`. The browser worker loads the bundle on demand. Keep THIRD_PARTY.txt current when changing versions. Update the service worker version whenever artifacts change.
