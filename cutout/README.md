# Source-pixel route cutouts

[Report](REPORT.md) · [19-route overview](overview.png) · [Yellow-volume close-up](yellow-volumes-closeup.png) · [Support treatments](support-variants.png) · [Plan written first](PLAN.md)

Newly saved routes use **实物剪影** with the F1 charcoal background. Existing
records keep explicit stored styles; records without a stored style adopt cutout on the next editor save. The detail and share selectors
can switch between cutouts, classic geometry and colour-first rendering.
The existing route/frontal, original-angle/wall-context and photo views remain.
Start/top labels still require manual edits. Cutout selection is automatic after
the user chooses a route colour; no photo-specific production coordinates exist.

## Reproduce locally

Use the existing `node_modules` symlink in this worktree; **do not run `npm ci`
into that shared symlink**. No dependencies were added. The optional colour-first
style uses the previously prepared ignored `public/models` assets; cutout does
not load DA2 or DeepLSD. Existing SlimSAM downloads on first detection unless
its verified cache is supplied.

```sh
npm run build
node node_modules/vite/bin/vite.js build --config tests/vite.batch.config.ts
```

Start separate local preview processes (these do not deploy anything):

```sh
node node_modules/vite/bin/vite.js preview --outDir .batch-dist --port 4191 --strictPort
node node_modules/vite/bin/vite.js preview --port 4192 --strictPort
```

Then run the exact six-fixture, 19-entry evaluation:

```sh
npm run evaluate:cutout
node --import tsx tests/cutout-regression.ts
BOULDER_MODEL_CACHE=/tmp/boulder-model-cache BASE=http://127.0.0.1:4192 node tests/cutout-ui.mjs
npm test
npm run typecheck
npm run lint
npm run build
```

The recorded batch used `BOULDER_MODEL_CACHE=/tmp/boulder-model-cache`. This is
optional: `tests/model-cache.mjs` verifies all four published files' hashes
before priming the browser's cache, and serves the installed matching runtime.
It is real WASM inference, not a stub. Omit that variable to use the normal
network/cache path. The measured timings exclude downloading weights.

Applicable historical checks, restricted to frontal fixtures:

```sh
BASE=http://127.0.0.1:4192 OUT=cutout/validation/yellow-ui node tests/e2e-yellow.mjs
BASE=http://127.0.0.1:4192 OUT=cutout/validation/structure-ui node tests/e2e-structure.mjs
FRONTAL_ONLY=1 BASE=http://127.0.0.1:4191 OUT=cutout/validation/round3 npm run test:round3
```

Set `BOULDER_MODEL_CACHE` for those commands too if using the optional verified
cache. `FRONTAL_ONLY=1` excludes banana from both the round-3 runner and checker;
it does not weaken the checks on the remaining images. The older v1/v2
multi-wall runners use excluded/angled fixtures and are outside this evaluation.

## Artifact layout

Each `<wall>/<colour>/` contains:

- `comparison.png`: 2400×1500 original analysis photo | actual round 4 | cutout.
- `card.png`, `round4.png`: 1080×1920 F1 cards; self-contained SVG counterparts.
- `original-angle.png`: full-image/context view; `support-lines.png`: support ablation.
- `layers/*.png`: real straight-alpha crops in source image coordinates.
- `input.json`, `round4.json`, `output.json`: exact selection, baseline geometry,
  matte layer positions/statistics and timings. PNGs are referenced by filename
  in the audit JSON; app persistence uses embedded data URLs.

Each wall's `photo.png` is the lossless corrected/cropped analysis image. The
renderer decodes the app's persisted JPEG (`quality=.9`) before extracting pixels;
`tests/cutout-regression.ts` reproduces that encoding and checks every PNG alpha.
The yellow correction quadrilateral is reused from the existing test only.

`checks.json`, `regression.json`, `ui/checks.json` and `validation/results.json`
record verification. Tests prove pipeline behaviour and reproducibility, not
perfect object recall or matting accuracy. Review all limitations in REPORT.md.
