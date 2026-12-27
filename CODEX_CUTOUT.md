# CODEX_CUTOUT — "cut out, don't redraw"

You are working in the git worktree `~/boulder-codex/cutout-seg` (branch `cutout-seg`, created from `color-first` commit fe86c25; round 4 is commit 35065fa on `master` in `~/boulder-codex/boulder-log`). App: "抱石日志", a Vite + React + TypeScript PWA bouldering route app that will later become a native mobile app. Flow today: photo -> perspective correction -> colour detection (one colour = one route) -> user picks a colour -> route card (F1 charcoal style, with 原角度 / original-angle and 正面 / frontal modes).

## New direction from the user
Stop re-drawing holds and volumes as vector geometry. Instead:

1. **Find precisely** every hold and every support volume of the chosen route colour. Be thorough: include small holds clustered on volumes (e.g. the small yellow holds on the big yellow volumes in yellow-real); no false holds. Start/top holds are NEVER auto-detected.
2. **Cut them out** of the (perspective-corrected) photo with accurate, smooth, anti-aliased alpha mattes: no jaggies, no halo of wall/background, no chunks of neighbouring holds of other colours.
3. **Post-process the cutouts** so they look clean: e.g. remove chalk/dirt and wall-texture bleed, gentle colour / white-balance normalisation per route colour, mild shadow/highlight cleanup while keeping the real form and depth, optional soft drop shadow.
4. **Composite** them onto a clean background in the original photo's position/perspective to form the route card. Keep the existing F1 charcoal card style/layout and the 原角度 and 正面 modes.

The wall/volume structure can either be kept as a few simple clean lines from existing work, or the volumes themselves can be cut out from the photo. Try both and judge honestly.

## Constraints
- Everything automatic at code level. No per-photo coordinates, no hand tracing, no per-image tuning.
- Must eventually run on a phone as a native app: prefer mature, research-backed open-source methods and small on-device models (e.g. SlimSAM / MobileSAM / EfficientSAM for masks; guided filter, closed-form or fast matting, ViTMatte-small-like refinement; edge-aware refinement). Large models only as quality references, never as the shipped path.
- Keep the code as simple as possible.
- Reuse proven components from rounds 1-4 and color-first (colour-first ownership, SAM/SlimSAM selection, knob detection, DeepLSD / Depth Anything V2 Small assets) rather than starting over.
- Research and justify choices; cite repos/papers. Licences must allow commercial use (no non-commercial models such as DSINE or PlaneRCNN).

## Assets already present
- `node_modules` is a symlink to `../color-first/node_modules` (do not reinstall into it destructively; if you must add a dependency, say so in REPORT.md).
- `public/models/` (git-ignored) and `.colorfirst-cache/` were copied from color-first: DeepLSD ONNX, Depth Anything V2 Small (fp16 / quantized), runtime.
- Prior outputs for comparison: `out-codex-4/` (round 4), `colorfirst/` (color-first report, review.json, per-wall folders). Git-ignored validation renders also exist in `~/boulder-codex/color-first/colorfirst/validation/` — you may read them, or re-render round 4 yourself.

## Test set
Frontal photos only: `tests/fixtures/` yellow-real, wall-red-blue, wc-render-1, wc-render-2, wc-render-3, wc-render-4. Do NOT use wall-banana or any angled/side shots. Use the same 19 routes as color-first.

## Deliverables (in `~/boulder-codex/cutout-seg/cutout/`)
1. `PLAN.md` — write this FIRST, including an honest critique of this direction (risks, where it may fail, alternatives).
2. `REPORT.md` — method, components (with sources and licences), per-route verdict better/same/worse vs round 4, model sizes, timing (desktop measured, phone estimate), open problems. Be honest.
3. `overview.png` — all routes.
4. Per route: a large side-by-side image `original photo | round 4 | cutout result`.
5. A close-up of the big yellow volumes with their small holds on yellow-real (photo | round 4 | cutout).

All tests must pass (`npm test` / existing test scripts, plus typecheck/lint/build). Commit on branch `cutout-seg`. Do NOT deploy anything, do not push, do not touch the `master` or `color-first` branches.

## User decisions (2026-10-21) — binding
- Do NOT train custom models. Only cut out precisely from the photo. Holds are mostly high-saturation colours that differ strongly from the wall, so colour is a strong cue. Pipeline: cut out precisely -> clean the colour (make it cleaner) -> replace the background.
- Key difficulty: many route holds sit on volumes (macros). Volumes that carry route holds must be correctly identified and extracted too, together with their holds. A volume may be the same colour as the route or a different colour (e.g. grey supports).
- Shared cleanup (same for all strategies, so results are comparable):
  1. guided-filter edge refinement of the matte (OpenCV-style guided filter, He et al.);
  2. foreground colour estimation (PyMatting `estimate_foreground_ml`, MIT, or an equivalent JS/TS port) to remove wall colour spill at edges;
  3. mild luminance normalisation that keeps hue;
  4. chalk push-back toward the route colour (NOT applied to grey / neutral volumes);
  5. outline + soft drop shadow generated from the matte;
  6. composite on a clean background in the F1 charcoal card style, with 原角度 / 正面 modes.
- Allowed components (commercial use OK): SlimSAM (already in code), Light HQ-SAM (Apache-2.0, ~42 MB, https://github.com/SysCV/sam-hq), MobileSAM / EfficientSAM-Ti, SAM 2.1 tiny (apple/coreml-sam2.1-tiny) as a quality reference only, OpenCV guided filter, PyMatting. AVOID: Ultralytics YOLO (AGPL), RMBG (non-commercial), EdgeSAM (non-commercial), BiRefNet (too large / salient-object only).
- Full research notes are in `RESEARCH.md` in this directory. Read it before writing PLAN.md.

## STRATEGY 2 — "segment everything, then assign by colour" (this worktree)
Three Codex agents run in parallel on different strategies: strategy 1 (colour-first, per-hold refine) in `~/boulder-codex/cutout`, strategy 2 (this one) in `~/boulder-codex/cutout-seg`, strategy 3 (two layers) in `~/boulder-codex/cutout-layer`. Work ONLY in this worktree / branch `cutout-seg`; never modify the other worktrees (you may read them).

1. Run SAM automatic mask generation (grid point prompts, e.g. 32x32 or adaptive, with stability-score / predicted-IoU filtering and NMS, as in the SAM AMG reference implementation) on the perspective-corrected photo, using a small allowed model (SlimSAM / Light HQ-SAM / MobileSAM). Cache the image embedding; reuse it for all prompts.
2. Assign each segment to a route colour using robust colour statistics (e.g. trimmed median in Lab/OKLab of the segment's interior, saturation-weighted, ignoring chalk highlights and shadows), reusing the existing colour clustering / colour-first ownership.
3. Build a containment hierarchy of segments: a large segment that contains same-route small segments = volume, the inner small segments = holds on it. Different-colour volumes (e.g. grey supports) count only if they carry route holds of the chosen colour.
4. Watch for over-fragmentation (one hold split into several segments, texture splitting a volume) and merge appropriately; watch for missed small holds (add extra point prompts at colour-detected blobs not covered by any segment).
5. Watch speed: report AMG time per photo on desktop and a phone estimate; propose how to make it phone-viable (fewer grid points, colour-guided prompts, low-res pass).
Then apply the shared cleanup and composite.
