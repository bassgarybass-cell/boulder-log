# Colour-first experiment

[Report and per-route review](REPORT.md) · [Critique and plan](PLAN.md) ·
[All 19 comparisons](overview.png) · [Analysis photographs](inputs-overview.jpg)

In the app, save/open a problem and select **色彩立体** in the detail screen or
share sheet. **经典几何** remains the default. The selection persists per problem.
Start/top holds remain manual.

## Run locally

From the repository root:

```sh
npm ci
python3 -m venv .colorfirst-cache/venv
.colorfirst-cache/venv/bin/pip install -r colorfirst/scripts/requirements-models.txt
.colorfirst-cache/venv/bin/python colorfirst/scripts/setup_models.py
npm run dev
```

Setup downloads pinned DA2 Small and DeepLSD weights, exports DeepLSD's dense
fields, verifies export parity, and copies the matching ONNX runtime into
`public/models/`. Weights and environment files are ignored by Git. Setup is
required before building a usable colour-first installation.

An optional local-cache path avoids downloading existing research weights:

```sh
.colorfirst-cache/venv/bin/python colorfirst/scripts/setup_models.py \
  --reuse ../strat-C \
  --depth-cache ../research/research/models/browser/onnx-community/depth-anything-v2-small
```

Those locations are read only. No sibling project is required for a fresh setup.
The initial SlimSAM download follows the existing app's Transformers.js path.
First use needs network access for uncached models. Successful image evidence
is stored in IndexedDB; selected geometry and the app shell can be used offline.
WebGPU with FP16 is preferred; browsers without that capability use quantized
DA2 plus FP32 DeepLSD through WebAssembly. Phone speed is not validated.

## Reproduce the evaluation

```sh
npm run build
node node_modules/vite/bin/vite.js build --config tests/vite.batch.config.ts
```

In separate terminals, run the local previews:

```sh
node node_modules/vite/bin/vite.js preview --outDir .batch-dist --port 4187 --strictPort
node node_modules/vite/bin/vite.js preview --port 4188 --strictPort
```

Then:

```sh
BASE=http://127.0.0.1:4187 node tests/colorfirst-batch.mjs
.colorfirst-cache/venv/bin/python colorfirst/scripts/contact_sheets.py
node tests/colorfirst-checks.mjs
node --import tsx tests/colorfirst-regression.ts
node --import tsx --test tests/geo/*.test.ts
BASE=http://127.0.0.1:4188 OUT=colorfirst/validation/yellow-ui node tests/e2e-yellow.mjs
BASE=http://127.0.0.1:4188 OUT=colorfirst/validation/structure-ui node tests/e2e-structure.mjs
BASE=http://127.0.0.1:4188 node tests/colorfirst-ui.mjs
npm run lint
```

The browser harness uses system Chrome or `CHROME_PATH`. By default SlimSAM
loads through its normal network/cache path. Set
`BOULDER_MODEL_CACHE=/tmp/boulder-model-cache` only if that directory contains
the four exact files listed in `tests/model-cache.mjs`; the optional helper
verifies their hashes before priming the browser cache. This runs real
inference, not a model stub. The final recorded run did not set this option.
The final batch was run serially; run performance measurements without other
validation browsers competing for resources.

CPU fallback smoke test:

```sh
BASE=http://127.0.0.1:4187 FORM_BACKEND=wasm BOULDER_WALL=wc-render-4 \
  OUT=colorfirst/wasm node tests/colorfirst-batch.mjs
```

## Files

Each `<wall>/<colour>/` contains the new `share-charcoal-9x16.png` and `share.svg`,
the matching `round4-*` card and SVG, `comparison.png`, `audit.jpg`, photo/structure
overlays, and exact input/output geometry JSON. Cards are 1080×1920.
Each wall also contains its corrected/cropped `photo.png`, detector output,
compressed actual neural fields, model diagnostic image, and contact sheets.

`timings.json` contains measured stages and component provenance for all 19
entries. `regression.json`, `checks.json`, `ui/checks.json`, and
`validation/results.json` record validation. `wasm/` holds the separately measured
CPU run. These generated reports are not phone benchmarks or held-out accuracy
measurements. Card dates/angle are fixed harness metadata, not inferred facts.
