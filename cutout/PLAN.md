# Cutout route cards — implementation and evaluation plan

Written before implementation on branch `cutout`, 2026-10-21.

## Honest critique

Photographic cutouts preserve real hold shape, bolt holes, facets, and depth that the earlier vector redraw loses. They also preserve mistakes: chalk, lighting, blurred edges, occlusion, wall texture, and colour contamination. A segmentation mask is not an alpha matte. Broad feathering hides jaggies but creates a wall-coloured halo; aggressive erosion removes small holds and thin features. Same-colour holds touching a volume may be inseparable as individual objects, even though their combined photographic cutout can preserve them. No automatic system here can promise complete detection or zero false positives on arbitrary walls.

Large support volumes are especially ambiguous: a painted wall panel can resemble a volume, while a chalk-covered small hold can resemble the wall. A model's confidence is not ground truth. Cleaning must remain gentle enough to retain the surface shading that communicates form. A photo-texture card may also be less visually coherent than the existing F1 illustration style. We will judge those failures openly on all 19 established frontal routes, without per-image coordinates, tuning, or hand tracing.

Alternatives to compare are (1) source cutouts with restrained existing structural lines and (2) source cutouts including the route-coloured support volumes. Existing round-4 rendering remains the visual baseline. Mature lightweight mask selection plus edge-aware matte refinement is preferred over a new large model; research and licence checks will determine which components are actually used. Large-model proposals are references only, never an unreported runtime dependency.

## Work sequence

1. Inspect the existing colour ownership, SlimSAM/SAM selection, knob detection, structure/depth assets, card renderer, fixture manifest, and tests. Preserve existing manual start/top marking and both original-angle and frontal modes. Record the exact 19-route test set.
2. Research primary repositories/papers and commercial-use licences for the reused models and the selected mask/matte method. Verify local model sizes. Reuse available code and cached assets; do not destructively install into the shared `node_modules` symlink.
3. Implement a small automatic source-pixel cutout pipeline: colour-owned object/volume selection, edge-aware antialiased alpha, conservative source-colour cleanup, and composition into the existing charcoal card layout. Keep original image coordinates and perspective consistent. Add focused regression tests for ownership, small attached holds, matte edges, and renderer/mode integration.
4. Run the exact six frontal fixtures (`yellow-real`, `wall-red-blue`, `wc-render-1` through `wc-render-4`) and the established 19 routes. Do not evaluate banana or angled fixtures. Render genuine round-4 comparisons from existing outputs or the recorded round-4 source, without changing another branch. Save intermediate masks and machine-readable metrics so visual claims are traceable.
5. Inspect every route and the large yellow-volume close-up. Compare support-volume cutouts and restrained structural-line variants. Record better/same/worse versus round 4, with failures and uncertainty; do not use self-consistency scores as accuracy measurements. Measure desktop processing time and clearly label phone projections as estimates.
6. Produce `cutout/REPORT.md`, `cutout/overview.png`, 19 large `original photo | round 4 | cutout result` images, and the matching yellow-volume close-up. Include sources/licences, model/download sizes, measurements, open problems, and reproduction commands.
7. Run all applicable existing test scripts plus `npm test`, TypeScript typecheck, lint, and production build. Fix failures, check final artifacts and git diff, then commit on branch `cutout`. Do not deploy, push, or modify `master`/`color-first` worktrees or branches.

## Completion criteria

- Both route-card view modes display real source cutouts in the existing F1 layout; no automatic start/top labels.
- Automatic rules apply uniformly to all fixtures, with no fixture-specific masks, coordinates, or parameters in the implementation.
- All 19 comparisons and the requested yellow close-up exist and have been visually reviewed; report verdicts reflect observed quality rather than the intended method.
- Tests, typecheck, lint, and build pass; limitations and any unmet quality ambitions are explicit.
- Deliverables and source changes are committed locally on `cutout`; nothing is deployed or pushed.

## Binding update received during implementation

The task and new `RESEARCH.md` arrived at 10:25, after this plan's original
10:11 creation. The research notes have now been read; the original plan is
preserved. Continue as strategy 1 in this worktree only: no training; add
crop-level SlimSAM refinement with colour/overlap guards, port PyMatting's MIT
multilevel foreground estimator, and derive a restrained outline and soft shadow
from alpha. Keep neutral volumes exempt from chalk recolouring. Re-evaluate all
19 entries and performance after these shared-cleanup changes. No other strategy
worktree, branch, deployment or remote is to be modified.
