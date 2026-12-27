# CODEX_REDRAW — "Strategy 2 finds it, Round 4 draws it"

You are working in the git worktree `~/boulder-codex/redraw` on branch `redraw`, started from commit
`fb28e3a` (branch `cutout-seg`, "strategy 2"). Work autonomously to completion. Commit regularly on
`redraw`. Do NOT push, deploy, or touch Vercel. Do not modify other worktrees.

## Product context
"抱石日志" is a Vite + React + TS PWA (later a native mobile app): photo → perspective correction →
colour detection (one colour = one route) → the user picks a colour → output a clean, beautiful
flat-geometric route card (F1 charcoal style), with 原角度 (original angle) and 正面 (front) modes.

## User-approved direction for this round
Combine the two best pieces we have:

1. **Detection + contours = strategy 2** (this branch, `fb28e3a`): SlimSAM automatic segmentation +
   colour assignment + containment hierarchy (volume vs. holds sitting on it). Use it ONLY to decide
   WHICH holds/volumes belong to the route and to get their accurate masks/contours.
   Read `~/boulder-codex/cutout-seg/cutout/REPORT.md` and `cutout/PLAN.md` here.
2. **Rendering = round 4** (commit `35065fa` in `~/boulder-codex/boulder-log`, file
   `src/lib/geo/volumes.ts` and the card renderer): total-least-squares straight outlines,
   inset-hexagon pocket fitting, shadow-robust vertex-connected apex facets, trimmed-mean flat tones,
   F1 charcoal card style, round 4 palette and shading strategy. Redraw the exact shapes found in (1)
   as clean flat-geometric 3D vector art. Do NOT paste photo pixels into the final card.
   (`git show 35065fa:src/lib/geo/volumes.ts`; the round 4 outputs are in `out-codex-4/`.)

The user LIKES round 4's redrawn visual / 3D feel and DISLIKES the merged version's jagged edges.

## Requirements
- **Contours:** strategy 2 masks → simplify into clean polygons / smooth curves: straight edges where
  the real facets are straight (TLS line fits), smooth curves (e.g. fitted splines/ellipse-like
  closed curves) for round holds and shells. Then apply round 4 faceting/shading on top.
- **Volumes:** show them correctly with real 3D faces (e.g. the grey support under yellow-real's
  yellow holds has 5 faces). Remove wrong/extra shadows: photo shadows must never become faces or
  tones; facet boundaries come from fold/edge evidence (round 4's shadow-robust vertex-connected
  facets), not shadow boundaries.
- **Colour:** round 4's palette / tone strategy for the 3D colours.
- **Edges:** smooth, anti-aliased vector output, no jaggies, no stair-steps, no wobble.
- **Small holds** (especially the small holds on the big yellow volumes in yellow-real) — this has
  been a repeated complaint: draw each hold from its REAL mask silhouette (not a circle/disc), with
  convincing form/depth shading in round 4's style (e.g. lit side / shadow side / small contact
  shadow derived from the silhouette and a consistent light direction), so they read as 3D objects
  sitting on the volume.
- **Bring in from the merged run** (branch `cutout-merge`, commit `9916661`, worktree
  `~/boulder-codex/cutout-merge`, report `~/boulder-codex/cutout-merge/cutout/REPORT.md`) ONLY:
  - removal of the rectangular frame artefact,
  - light / paper background for dark routes,
  - the recovered grey supports (WC3 middle / lower),
  - speed improvements (8×8 automatic-mask grid, encoder/embedding caching).
  Do NOT bring its edge tightening or its occlusion fill.
- **Constraints (unchanged):** no custom model training; fully automatic at code level (no
  hand-tracing, no per-photo coordinates or per-route special cases); commercial-OK licences only;
  small on-device models (SlimSAM q8 ~14 MB already used; avoid adding models unless clearly
  justified); simple code; start/top holds are NEVER auto-detected; keep 原角度/正面 modes working;
  keep the app minimal.
- **Test set:** frontal photos only — yellow-real, wall-red-blue, wc-render-1..4 — the same 19
  routes used by strategy 2 / merged runs. No angled/side photos.
- Background reading: `RESEARCH.md` here, both REPORT.md files above, round 4 code.

## Deliverables (output folder `redraw/` in this worktree)
1. `redraw/PLAN.md` FIRST (before coding): the pipeline, how masks become polygons/curves, how round 4
   facets/tones are applied, small-hold rendering, shadow rejection, what is taken from the merge.
2. Implementation in `src/` with tests; `npm test` and `npm run typecheck` must pass (add tests for
   contour simplification and small-hold rendering).
3. `redraw/REPORT.md` — honest: per-route better/same/worse vs round 4 AND vs strategy 2 (19 routes),
   timings (first route per photo, colour switch), model sizes, open problems.
4. `redraw/overview.png` — all 19 routes.
5. Per-route LARGE side-by-sides: original | round 4 | strategy 2 | new redraw.
6. A yellow-real big-volume close-up (same 4 columns) focused on the small holds on the big yellow volumes.
Commit on `redraw` regularly. No push, no deploy.
