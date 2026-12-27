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
npx vite preview --port 4173 && node tests/e2e.mjs   # headless phone-viewport e2e, writes artifacts/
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
- Convex inset volumes use an image-fitted ring of faces: sustained edge/ridge contrast, per-face brightness consistency, and joint line/corner refinement. The floor and recessed side walls are distinguished from the lip, using measured offsets and top-left light polarity. Other supports use at most four broad convex planes, with a two-tone fallback for weak evidence.
- Gradient-directed circle detection recovers same-material screw-on holds and excludes them from facet fitting. Minimum relative area, circular coverage and edge strength reject tiny seam/label artifacts; overlapping proposals are suppressed only after scoring. Selected hold masks are also excluded from support face fitting.
- Mounted hold selections are cleaned of tape and split into material components of different sizes. Wall-hold cleanup trims neutral cast shadows while preserving selected chalk/highlight edges and small worn patches. All small holds still use the existing smooth tone-band renderer.
- Geometry cache version is now 5. A volume-only SAM coverage check prevents a single prompt from dropping another selected volume. Colour detection and perspective correction are unchanged.
- Regression: `npx tsx --test tests/geo/*.test.ts`. Run `npm run build`, start `npm run preview -- --port 4173`, then run `OUT=out-codex-2/after node tests/e2e-yellow.mjs` and `OUT=out-codex-2/v2 node tests/e2e-v2.mjs`. Tests use system Chrome or Playwright Chromium; `CHROME_PATH` overrides the browser. `SWIFTSHADER=1` forces the software GPU for cross-backend checks.
- The yellow test captures its actual photo, selections and geometry. `node tests/geo/replay.mjs out-codex/after /tmp/boulder-replay` re-renders these inputs without SAM or a preview server. See `out-codex/REPORT.md` for visual comparisons, measurements and limitations.
- Round 2: `node tests/geo/qa.mjs out-codex-2/after out-codex-2` creates photo overlays, the support and wall-hold audits, and round 1/2 comparisons. See `out-codex-2/REPORT.md`. The yellow fixture has **two** visible yellow holds on its grey support, **six** on the wall, and **four** on the yellow volumes; the test no longer uses per-photo hold taps. A separate synthetic regression checks three differently sized holds joined by tape.
