# 抱石日志 Boulder Log (MVP)

Mobile-first offline PWA for logging indoor bouldering problems from one photo.
Vite + React + TypeScript + Tailwind, Dexie (IndexedDB), transformers.js v3 (SlimSAM) in a Web Worker.

Flow: 拍照 → ① 拉正墙面 (4-corner homography, optional 2-panel kinked wall, WebGL warp with JS fallback)
→ ② 圈岩点 (tap = SlimSAM mask → smoothed polygon; manual ellipse fallback; tap again to cycle 起步/手点/脚点/完攀)
→ ③ 线路信息 → detail / share PNG (4:5, 9:16) / tilt view / lists (今天, 项目, 已完攀) / 复盘 review.

```
npm install
npm run dev          # http://localhost:5173
npm run build        # -> dist/ (static; serve with COOP/COEP headers from vercel.json for multithreaded wasm)
npm run test:round3   # self-hosted headless batch, writes out-codex-3/
```

Notes
- Model `Xenova/slimsam-77-uniform` (Apache-2.0), q8 (~14 MB) is fetched from huggingface.co on first use and cached by transformers.js (Cache API).
  The ONNX Runtime wasm is loaded from jsDelivr at runtime and cached by `public/sw.js`; the 21 MB copy Vite would bundle is dropped at build time.
- All data stays on the device (IndexedDB). No accounts.
- Licenses: React/Vite/Tailwind/Dexie (MIT/Apache-2.0), transformers.js & onnxruntime-web (Apache-2.0 / MIT), SlimSAM weights (Apache-2.0).
- Test photos in `tests/fixtures/` are from Wikimedia Commons, by Strubbl, CC BY-SA 4.0
  ("Boulderwand im DAV Kletterzentrum Bad Tölz 2026-02-14.jpg", "Boulderwand Isarflimmern im DAV Kletterzentrum Bad Tölz 2026-02-14.jpg"). Not shipped in the build.

## v2 – colour routes
- After correction the photo is analysed at 768 px in a worker (`src/lib/colorDetect.ts`): wall background via local colour mode, Lab foreground, colour-constrained components, volume detection. Holds are grouped by colour into a palette.
- Tap a colour to select all its holds. Then 补点 (SlimSAM tap) / 删点 / 标起/终 (start ≤2, top). 吸色 = eyedropper. 含造型 toggles volumes.
- Colour outlines are refined in the background with SlimSAM using the blob seed points.
- Route colour is stored on `Problem.color`. It sets the default title (绿线) and the accent in lists, share and thumbnails.
- Test: `node tests/e2e-v2.mjs` (BASE / OUT env). Note: `tests/e2e.mjs` is the v1 flow and is outdated.

## v4 – geometric route image (step 1)
- On save, the selected route is turned into flat vector geometry in a worker (`src/lib/geo/compute.ts`, `src/workers/geo.worker.ts`):
  smoothed hold outline, 3–4 tone bands from k-means on blurred L* (light from top-left, per-hold normalisation, speck removal),
  bolt hole as a dark circle, volumes as straight-edged polygons with tone bands.
- Non-route volumes that carry route holds (`src/lib/geo/supports.ts`: colour-detected volumes + SlimSAM multimask probe) are drawn in neutral grey.
- Only the route colour is drawn. Start/top are never auto-assigned; 起/顶 markers appear only if tagged.
- Background: charcoal `#16181B` or paper `#EEEBE4`, auto by route lightness, toggle in the share sheet (stored per problem).
  Faint t-nut dot grid: lattice fit (gaps filled inside the hull), else detected dots, else none. Hairline frame when the photo was rectified.
- Share card (`src/lib/geo/svg.ts`): F1 layout, 9:16 and 4:5, SVG → PNG. Old card = 照片 style. Detail and list thumbnails use the geometry; 原图 toggle on detail.
- Geometry is cached on the problem (`geo`, keyed by `geoKey`) and rebuilt in the background for old/stale problems.
- Tests: `node tests/e2e-yellow.mjs` (real yellow route; writes `artifacts/v4-geo/`), `OUT=artifacts/v4-geo/v2 node tests/e2e-v2.mjs`.
  Node harness: `tests/geo/geo-node.ts` + `tests/geo/shot.mjs`. `window.__geoBench(id)` times compute on the main thread (CDP CPU throttling does not apply to workers).

### Automatic volume facets
- Volume rendering uses bounded photo crops in the existing worker. Dominant-chroma cleanup and opposing convexity defects separate merged instances; polygon simplification and line refitting recover straight outlines.
- Convex inset volumes use an image-fitted ring of faces: sustained edge/ridge contrast, per-face brightness consistency, and joint line/corner refinement. The floor and recessed side walls are distinguished from the lip, using measured offsets and top-left light polarity. Pyramidal volumes now try the shadow-robust vertex/apex fit described below; unsupported models retain the bounded broad-plane fallback.
- Gradient-directed circle detection recovers same-material screw-on holds and excludes them from facet fitting. Minimum relative area, circular coverage and edge strength reject tiny seam/label artifacts; overlapping proposals are suppressed only after scoring. Selected hold masks are also excluded from support face fitting.
- Mounted hold selections are cleaned of tape and split into material components of different sizes. Wall-hold cleanup trims neutral cast shadows while preserving selected chalk/highlight edges and small worn patches. All small holds still use the existing smooth tone-band renderer.
- Geometry cache version is now 5. A volume-only SAM coverage check prevents a single prompt from dropping another selected volume. Colour detection and perspective correction are unchanged.
- Regression: `npx tsx --test tests/geo/*.test.ts`. Run `npm run build`, start `npm run preview -- --port 4173`, then run `OUT=out-codex-2/after node tests/e2e-yellow.mjs` and `OUT=out-codex-2/v2 node tests/e2e-v2.mjs`. Tests use system Chrome or Playwright Chromium; `CHROME_PATH` overrides the browser. `SWIFTSHADER=1` forces the software GPU for cross-backend checks.
- The yellow test captures its actual photo, selections and geometry. `node tests/geo/replay.mjs out-codex/after /tmp/boulder-replay` re-renders these inputs without SAM or a preview server. See `out-codex/REPORT.md` for visual comparisons, measurements and limitations.
- Round 2: `node tests/geo/qa.mjs out-codex-2/after out-codex-2` creates photo overlays, the support and wall-hold audits, and round 1/2 comparisons. See `out-codex-2/REPORT.md`. The yellow fixture has **two** visible yellow holds on its grey support, **six** on the wall, and **four** on the yellow volumes; the test no longer uses per-photo hold taps. A separate synthetic regression checks three differently sized holds joined by tape.

## v6 – multiple walls and original-angle structure

- Import automatically removes full-width dark phone UI bands from tall screenshots. Ordinary photos retain their full extent. Skip perspective correction to retain the original camera angle.
- Material components complement local background subtraction, recovering pale teal and neutral volumes while filtering repeated lettering, thin tape, flat markers, and floor clutter. SlimSAM support probes add neutral volumes to both the palette and hit-testing; volume-only colours are selectable.
- Curved volumes use smooth silhouettes and broad measured shading. Planar volumes retain fitted straight faces. Support cleanup preserves a neutral body when its mounted holds are brightly coloured; neutral lettering cannot become screw-on knobs.
- Detail and share offer **原角度** (or **墙体** for a previously corrected image). The structure view keeps the full photo extent, draws non-route volumes as line-work, and overlays coloured route geometry. A bounded gradient/Hough pass selects a few confident seams, plane breaks and floor lines. This is a photo-perspective approximation, not a recovered 3D mesh.
- Geometry cache version is 6; context volumes are persisted with the problem and included in its cache key. SAM embedding/refinement requests are serialized.
- `npm run test:round3` builds a separate frozen harness, starts a local preview, runs actual colour/SlimSAM/geometry workers on seven fixtures, checks every detected route, and writes cards, overlays, structural views, JSON evidence and contact sheets. It downloads SlimSAM/ONNX on a cold browser and needs network access. `OUT` changes the output directory; `BASE` uses an existing batch preview.
- For focused diagnostics: `BASE=http://localhost:4174 BOULDER_WALL=wall-banana BOULDER_COLOR=teal OUT=/tmp/boulder-probe node tests/batch-routes.mjs` against a dev server. `SAM=0` is a detector-only diagnostic, not the acceptance test. Filter variables have a project prefix to avoid npm's `COLOR` environment variable.
- On an unreliable network, `BOULDER_MODEL_CACHE=/path/to/cache` primes the browser Cache API from the four original SlimSAM files (two JSON configs and two quantized ONNX files, flat directory). `tests/model-cache.mjs` verifies their SHA-256 against revision `5850ab45f587c112167512ffef949107115e26a0` before use and serves the matching installed transformers.js ONNX runtime in place of its CDN copy. Inference still runs in the real application worker. Without this option the normal download path is used.
- Maintained checks: `npm run build`, `npm run lint`, `npx tsx --test tests/geo/*.test.ts`, `node tests/e2e-yellow.mjs`, `node tests/e2e-v2.mjs`, `node tests/e2e-structure.mjs`, and `npm run test:round3`. The yellow/v2/structure browser tests need the production preview on port 4173; `BASE` and `OUT` override it. `SWIFTSHADER=1` selects software rendering.
- The six round-3 photos/screenshots were supplied for local testing. They are not included in the production bundle. See [round 3 report](out-codex-3/REPORT.md) for the visual audit, timings and remaining errors.

## v7 – shadow-robust planar ridges

- Convex planar volumes without a fitted pocket are tested against a single-apex model. Straight ridges join existing silhouette vertices to one shared interior point; triangles tile the outline exactly. Face count follows the polygon and supported topology, with no five-face output cap or fixture-specific coordinates.
- A near/far difference of log luminance suppresses graded illumination boundaries. Signed, trimmed segment evidence rejects bolt-dot outliers; selected holds and samples outside the silhouette are excluded. A broad-to-narrow, spatially diverse search locates the junction, and every proposed ridge needs evidence. Flat/shadow-only surfaces and unsupported topologies keep the previous fallback.
- Geometry cache version is **7**. Pocket geometry, small-hold rendering, colour selection, SAM, silhouettes and wall-line detection are unchanged.
- `tests/fixtures/grey-support-ridges.json` contains approximate user-labelled ridge endpoints **only for assertions**. The real-photo test checks five faces and their shared edges across six pixel/compression variants. Synthetic tests vary face count, rotation, material, cast shadow and occlusion, including negative shadow-only controls.
- Run the maintained tests above. To reproduce round 4 artifacts, direct the live batch to `ROUND=4 OUT=out-codex-4/batch`, the yellow E2E to `OUT=out-codex-4/after`, then run `npx tsx tests/round4-regression.ts` and `node tests/round4-images.mjs`. The regression script extracts round 3's `c32aa7f` source into a temporary directory and compares both algorithms on identical saved pixels/selections; it removes that temporary source afterwards.
- See [round 4 report](out-codex-4/REPORT.md) and [annotation / before / after](out-codex-4/grey-support-before-after.png). A hard shadow can still mimic a crease; merged masks, cropped curves and incomplete neutral-support discovery remain limitations.

## Redraw — strategy 2 finds it, round 4 draws it

New colour-selected routes default to **立体重绘**: automatic SlimSAM masks and containment feed the existing round-4 vector palette, TLS outlines, pockets and apex facets. Mounted small holds use actual local masks. Original-angle/front views remain available, with paper for dark material and no photo-boundary frame. Saved polygon selections are matched by overlap so a blob spanning multiple volumes keeps its child instances.

This is an evaluated experiment with known visual regressions, not a complete segmentation/reconstruction claim. See [the 19-route report](redraw/REPORT.md), [gallery](redraw/index.html), [overview](redraw/overview.png) and [yellow close-up](redraw/yellow-volumes-closeup.png). The report contains reproduction commands, measured timings and the per-route comparison against both baselines. `npm test` includes contour and small-hold regressions; `npm run test:redraw` runs the six-photo browser batch against the frozen local harness.

## Redraw 2 — evidence-gated form and one paper background

`立体重绘` now uses a separate recess vote, existing DA2 Small q8 as a soft depth vote, measured curved bands, vector openings, material-purity rejection and neutral-carrier recovery. All redraw views and exports use the same beige paper. Optional 3 / 4 / 5 tone controls preserve masks and geometry; the default remains 3.

See [the round-two report](redraw2/REPORT.md), [19-route gallery](redraw2/index.html), [yellow regression close-up](redraw2/yellow-volumes-closeup.png) and [tone comparisons](redraw2/tones/index.html). Some scoops, creases and small items remain unresolved. Previous `redraw/` evidence is preserved and hash-checked. Run `npm test`, `npm run typecheck`, then use the report's frozen-harness commands for inference, UI and artifact checks. No deployment is involved.
