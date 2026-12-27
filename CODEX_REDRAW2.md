# CODEX_REDRAW2 — redraw round 2: correct 3D form, keep curves, recover items, beige paper

You are working in the git worktree `~/boulder-codex/redraw` on branch `redraw`, continuing from
commit `1937384` (previous round: `CODEX_REDRAW.md`, outputs in `redraw/`, report
`redraw/REPORT.md`). Work autonomously to completion. Commit regularly on `redraw`.
Do NOT push, deploy, or touch Vercel. Do not modify other worktrees. Do NOT delete or overwrite the
previous `redraw/` outputs — they are the "previous redraw" baseline for comparisons.

## Product context
"抱石日志" is a Vite + React + TS PWA (later a native mobile app): photo → perspective correction →
colour detection (one colour = one route) → user picks a colour → clean, beautiful flat-geometric
route card (F1 charcoal style), with 原角度 (original angle) and 正面 (front) modes.

## Current direction (user-approved, unchanged)
- **Detection + contours = strategy 2:** SlimSAM automatic segmentation + colour assignment +
  containment hierarchy (volume vs. holds sitting on it) decides WHICH holds/volumes belong to the
  route and gives accurate masks/contours.
- **Rendering = round 4:** TLS straight outlines, inset-hexagon pocket fitting, shadow-robust
  vertex-connected apex facets, trimmed-mean flat tones, round 4 palette / shading, F1 charcoal
  style. Clean 3D vector art; no photo pixels in the card.

Previous round result (Codex self-review, 19 routes): vs round 4 7 better / 7 same / 5 worse;
vs strategy 2 4 / 9 / 6. Read `redraw/REPORT.md` and `redraw/review.json` first.

## MUST NOT REGRESS (the user's favourite part)
yellow-real big yellow volumes: clean straight hexagons, correct inner pocket faces, the 5-face grey
base sharing one apex vertex, and the small holds on the big yellow volumes drawn from their REAL
silhouettes with lit side / shadow side / small contact shadow. Add an automated regression check
for this (e.g. face count, straightness, small-hold count/shape metrics) and show it in the close-up.

## Goals for this round
1. **Convex vs concave correctness.** Failures: `wc-render-1` purple — the top wedge was wrongly made
   a concave pocket; `wc-render-4` red — a concave ring was drawn as a convex disc. Make the
   pocket-vs-protrusion decision robust and general: e.g. shading gradient direction relative to a
   per-photo estimated light direction (lit rim on the far side + shadow on the near side ⇒ pocket;
   opposite ⇒ protrusion), rim/inner-edge relations (inner contour with consistent inset + inner
   shadow band ⇒ pocket), and Depth Anything V2 Small (already in the repo,
   `public/models/model_quantized.onnx`, Apache-2.0) as a SOFT vote only (relative depth of the
   inner region vs the rim). Combine votes with a clear rule and a confidence; when uncertain, prefer
   the safer rendering (flat / mild convex), never a confident wrong pocket. Fully automatic,
   no per-photo or per-route tuning.
2. **Do not flatten curved surfaces and folds.** Regressions: yellow-real teal, yellow-real pink,
   wall-red-blue red became flatter than strategy 2. Classify each surface region as faceted vs curved
   (e.g. TLS straight-edge residuals, contour curvature distribution, DeepLSD/edge line support,
   smoothness of the photo shading / depth). Curved → smooth curved outline (fitted spline from the
   strategy 2 mask) + soft curved shading bands in round 4 style (2–3 tones following the real
   shading / fold lines). Facets only where facets are real. Keep folds/creases visible as curved
   lines or band boundaries.
3. **Recover missed / merged items, reject false patches.**
   - yellow-real: the grey neutral volume on the right was lost — recover it.
   - wc-render-3 black: reduced to a single volume — split / recover the separate volumes.
   - wall-red-blue pink: a false pink patch appeared — reject it.
   Improve neutral-colour (grey/white/black) volume detection and ownership (a neutral volume belongs
   to the route if route holds sit on / are contained by it; use containment + adjacency + edge
   evidence, not colour alone). Add false-patch rejection (e.g. minimum chroma purity, texture/
   specularity checks, shape plausibility, support from SAM mask stability, reject chalk/tape/logos/
   reflections). Keep it general.
4. **Background: ONE uniform light beige paper background for ALL cards** (user decision). Remove
   the per-colour automatic background switching. Make sure dark/black routes and grey volumes stay
   clearly readable on beige: e.g. consistent outlines, tone separation from the paper, subtle
   contact shadows. All 19 cards must look like one consistent style.
5. **Keep:** smooth anti-aliased vector edges (no jaggies / stair-steps / wobble); no photo pixels in
   cards; wrong photo shadows never become faces or tones; and, if it can be recovered automatically,
   the white worn feature on the right yellow volume's edge (yellow-real) as a subtle drawn detail.

## Constraints (unchanged)
No custom model training; fully automatic at code level (no hand-tracing, no per-photo coordinates,
no per-route special cases); commercial-OK licences only; small on-device models (SlimSAM q8 ~14 MB,
DA2 Small and DeepLSD already present — avoid adding new models unless clearly justified); simple
code; start/top holds are NEVER auto-detected; keep 原角度 / 正面 modes working; keep the app minimal.
**Test set:** frontal photos only — yellow-real, wall-red-blue, wc-render-1..4 — the same 19 routes.
No angled/side photos.

## Deliverables (NEW output folder `redraw2/` in this worktree)
1. `redraw2/PLAN.md` FIRST (before coding): approach for each of goals 1–5, how the convex/concave
   vote works, faceted-vs-curved classification, neutral-volume ownership and false-patch rejection,
   background change, and the regression guard for the yellow big volumes.
2. Implementation in `src/` with tests; `npm test` and `npm run typecheck` must pass (add tests for
   convex/concave decision, faceted-vs-curved classification, false-patch rejection, uniform background).
3. `redraw2/REPORT.md` — honest: per-route better/same/worse vs round 4, vs strategy 2 AND vs previous
   redraw (19 routes); for each goal 1–5 whether it was met (with the specific routes named above);
   timings (first route per photo, colour switch); model sizes; open problems.
4. `redraw2/overview.png` — all 19 routes.
5. Per-route LARGE side-by-sides: original | strategy 2 | previous redraw | new redraw2.
6. yellow-real big-volume close-up (same 4 columns), focused on the hexagons, grey base and small holds.
Commit on `redraw` regularly. No push, no deploy.

## UPDATE from the user (13:35): tone-count comparison
Currently each hold/volume face uses only 3 tones (highlight, midtone, shadow). The user wants fuller volume. Add a tone-count option to the round-4-style shading and produce a comparison: 3 tones (current) vs 4 tones vs 5 tones (e.g. add a light-mid and/or a deep shadow / reflected-light tone), same palette logic, smooth vector bands, no jaggies, keep it clean and flat-geometric, not muddy. Deliver redraw2/tones/ with, for yellow-real yellow (incl. big-volume close-up), wall-red-blue teal, wc-render-2 black and one more route, a large side-by-side: original | 3 tones | 4 tones | 5 tones, and note in REPORT.md which reads best. Keep the default at 3 until the user chooses.
