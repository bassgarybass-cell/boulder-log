# Two photographic layers

Read [PLAN.md](PLAN.md), [REPORT.md](REPORT.md), [overview.png](overview.png), and
[yellow-volumes-closeup.png](yellow-volumes-closeup.png). Every route has a large
`comparison.png` (photo | round 4 | cutout F1 card), registered `comparison-art.png`,
`volume-comparison.png` (photo | holds with support lines | two photo layers),
separate `holds.png` and `volumes.png`, and both card view modes.

In the app choose **照片抠图** on the detail screen or share sheet. This evaluated
strategy is an explicit style choice; existing saved styles and defaults remain.
Start/top labels are manual. 正面 is the existing route framing of the corrected
photo; 原角度 preserves the photo's composition and context. No new 3-D view is
inferred, and skipped perspective correction cannot be reconstructed afterward.

## Reproduce

Use the existing `node_modules` installation. No JavaScript dependency was added.
This worktree keeps Vite and TypeScript caches in `.cutout-cache`, outside the
shared `node_modules` symlink.

The existing colour-first depth/line assets must be in `public/models/` (see
`colorfirst/README.md`). Restore SlimSAM's original box embeddings once:

```sh
python3 -m venv .cutout-cache/venv
.cutout-cache/venv/bin/pip install -r cutout/scripts/requirements-export.txt
.cutout-cache/venv/bin/python cutout/scripts/setup_sam_boxes.py
```

`--sam-cache /path/to/cache` can reuse the pinned original decoder. Export checks
source SHA-256 and pretrained point-weight identity. There is no training. The
output decoder replaces the original; it adds about 3 KB, not a second encoder.
Model binaries remain git-ignored. `sam-box-export.json` records hashes and sizes.

```sh
npm test
npm run typecheck
npm run lint
npm run build
BOULDER_MODEL_CACHE=/tmp/boulder-model-cache node tests/cutout-sam-parity.mjs
npm run dev -- --port 4193 --strictPort
```

In a second terminal:

```sh
BASE=http://127.0.0.1:4193 BOULDER_MODEL_CACHE=/tmp/boulder-model-cache npm run test:cutout
node --import tsx tests/colorfirst-regression.ts
```

The optional SlimSAM cache helper verifies the four files against their upstream
hashes. Without the environment variable, the browser downloads/caches them.
The crop decoder is loaded from the locally generated model asset. The batch
starts with the persisted colour-first corrected photographs, colour selections,
and measured neural evidence, then runs fresh small-model crop inference and the
same cleanup code used by the app. `timings.json` separates current measurements
from inherited upstream timings. This is a controlled continuation, not a claim
that all upstream inference was remeasured in this batch.

Production UI and the retained frontal legacy regression:

```sh
npm run preview -- --port 4194 --strictPort
BASE=http://127.0.0.1:4194 BOULDER_MODEL_CACHE=/tmp/boulder-model-cache node tests/cutout-ui.mjs
BASE=http://127.0.0.1:4194 OUT=cutout/validation/yellow BOULDER_MODEL_CACHE=/tmp/boulder-model-cache node tests/e2e-yellow.mjs
BASE=http://127.0.0.1:4194 OUT=cutout/validation/structure BOULDER_MODEL_CACHE=/tmp/boulder-model-cache node tests/e2e-structure.mjs
BOULDER_FRONTAL=1 OUT=cutout/validation/round3 BOULDER_MODEL_CACHE=/tmp/boulder-model-cache npm run test:round3
```

The old `e2e-v2.mjs` and full seven-wall round-3 mode include photos outside the
explicit six-photo scope, so use the frontal mode and the yellow/structure/new
cutout UI tests for this experiment. Do not run wall-banana here.

For timings without development hot reload, build and preview the frozen harness:

```sh
node node_modules/vite/bin/vite.js build --config tests/vite.cutout.config.ts
node node_modules/vite/bin/vite.js preview --outDir .cutout-dist --port 4195 --strictPort
BASE=http://127.0.0.1:4195 BOULDER_MODEL_CACHE=/tmp/boulder-model-cache npm run test:cutout
```
