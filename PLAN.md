# Colour first: critique and implementation plan

Written before implementation, 2026-10-21. Scope: this `color-first` worktree;
local commit only, no deployment, no writes to `../boulder-log`.

## Honest critique

Colour is the right *ownership* signal for a route, but neither one material =
one hue nor one hue = one route is universally true. Chalk, shade, dual texture,
neutral supports and reused colours break those assumptions. Keep the proven
Lab palette, material cleanup, SlimSAM selection and manual editing rather than
replace them with a threshold mask.

A mandatory colour AND depth test would discard small real holds. DA2 Small
predicts relative inverse depth at limited resolution, not measured wall
distance; it can flatten a shallow hold, imprint texture, or hallucinate relief
on a sign. Use three states: corroborated, unresolved, and rejected only with
independent artifact evidence. Never turn missing depth into evidence of absence.
Likewise, nearby depth peaks are proposals for instance splitting, not proof.
Only split if a material-mask neck or sustained boundary agrees.

Soft shading is a better use of small-model depth than hard normal clustering.
Differentiate a smoothed, locally detrended depth field, apply bounded top-left
lighting, and emit a few smooth vector regions. Do not normalize every tiny
depth ripple into a dramatic dome. Small/unresolved holds keep the established
photo-based tone renderer. Keep actual pocket and supported apex topology when
strong; the corrected yellow support's five faces and both inset hexagons are
regression requirements, not shapes to reinvent.

Depth and colour are correlated predictions from the same photograph, not two
independent sensors. Neither agreement nor a clean illustration certifies
physical geometry. The reports disagree on DeepLSD's shadow performance because
their resolution/crop/protocols differ; Strategy C's 9/10 is a local diagnostic,
not a guarantee for every image. DeepLSD should supply candidate edges, with
depth and object masks filtering wall lines and validating uncertain facets.

The <1.5 s requirement must include preparation, inference and geometry, not
only the final worker. Existing SAM preparation already exceeds that on some
desktop cases. Share the image-level depth/line result across colours and cache
it; measure cold/warm inference and end-to-end stages separately. Do not claim
phone acceptance from desktop Chrome or Core ML on a Mac.

## Component decisions (COMBINE)

| Element | Chosen component | Arbitration |
| --- | --- | --- |
| Route ownership / palette | Round 1–4 Lab/material detector | Preserve existing selection and editing behavior |
| Silhouette selection | Existing q8 SlimSAM + coverage guards | Colour-constrained recovery; preserve small real holds |
| Touching volumes | Existing opposing-concavity split, assisted by depth | Never split on a depth ripple alone |
| Mounted knobs | Existing material/circle detector | Preserve the audited 12-hold yellow inventory |
| Reliable flat geometry | Round-4 pocket/apex fitter | Keep strong validated fits; avoid generic hard partitions elsewhere |
| Curved/uncertain form | DA2 Small depth with local plane removal | Smooth bounded normals and vector tonal regions; explicit fallback |
| Wall/volume line evidence | Strategy C DeepLSD dense model | Depth-supported, sparse lines; no unfiltered line soup |
| Non-route supports | Existing support probes and context | Preserve neutral outlines/form beneath route holds |
| Edges | Existing subpixel contours, conservative cubic smoothing | Keep straight planar edges; don't round genuine corners |
| Cards / original angle | Existing SVG and charcoal 9:16 renderer | New persisted render-style toggle; original style remains available |

The browser path must run actual small-model inference on-device. A Python
offline result alone is insufficient app integration. Native Core ML packages
are feasibility evidence only; do not count an unused package as shipped.
Keep model files out of Git, pin sources/hashes and document commercial terms
from primary sources. Budget all concurrently selected neural weights, including
SlimSAM, below about 100 MB; do not silently load both depth precisions.

## Execution and evaluation

1. Read all five requested reports and inspect the frontal inputs and round-4
   cards. Baseline is commit `35065fa`, already checked out on `color-first`.
2. Implement optional image-level depth/line inference with caching, bounded
   processing, explicit error/fallback status, and persisted style selection.
   Implement colour-first geometry in a separate path so old rendering remains
   reproducible on identical selections.
3. Run every detected palette colour on **only** corrected
   `tests/fixtures/yellow-real.png`, `wall-red-blue.jpg`, and cropped
   `wc-render-1.png` through `wc-render-4.png`. Include neutral palette entries
   but do not call them confirmed routes. No banana image in this evaluation.
4. Save source crop, selection/evidence JSON, new charcoal 1080×1920 cards and
   SVGs, matching round-4 baseline cards, photo overlays and side-by-side audits
   under `colorfirst/`; generate `colorfirst/overview.png`.
5. Inspect every wall/colour comparison and enlarged failure cases myself.
   Record better/same/worse per route and component provenance, unresolved
   selection errors, timings and model sizes in `colorfirst/REPORT.md`.
6. Run existing unit/build/lint and maintained UI tests in this worktree, using
   separate output directories. Add meaningful synthetic depth/line tests and
   style/cache/export checks. Preserve originals and existing committed reports.
7. Update this plan with deviations after evidence, document reproducible
   commands, check the diff, and commit locally on `color-first`.

## Acceptance boundaries

No automatic start/top tagging. No fixture names, annotation coordinates, or
per-photo corrections in production inference. Compare round 4 and new style
using the same source pixels and selected masks. Report visual failure honestly
even if numerical checks pass. A missed quality/speed target is a measured
limitation, not grounds to omit a route or label an inference failure success.

## Execution record and deviations

The critique above was written first. The implementation and six-image review
are now in `colorfirst/REPORT.md`; exact inputs, actual model tensors and the
19 controlled comparisons are retained there.

- The app now runs DA2 Small and DeepLSD fields in its own worker, prefers
  WebGPU FP16 and provides a measured WebAssembly path. Image-content/revision
  caching is independent of route colour; geometry keys distinguish the style.
  Stale computations cannot overwrite a newer problem/style, and share controls
  cannot export the previous preview while a new style is still rendering.
- Original detector/SlimSAM/material/knob algorithms are unchanged. Context,
  original-angle view, manual roles and existing SVG rendering are retained.
  Original rendered geometry is checked against actual commit `35065fa` on all
  19 identical inputs.
- The browser exports DeepLSD's dense network, not its native `pytlsd`/NFA/Ceres
  postprocessor. A small field-guided segment extractor replaces that stage.
  Strategy C's 9/10 edge result is not inherited as an accuracy claim.
- A high-confidence existing pocket or apex wins; line-supported planes can
  win; resolved alternatives receive soft depth form. Small unresolved holds
  retain photo tones. Some wrong old pocket/apex fits survive this compromise,
  and some true planar faces become less clear. These are explicit failures in
  the per-route report, so the original style remains the default.
- New support recovery uses neutral-material contrast plus local depth relief
  and an uncovered chromatic mounted hold. Visual inspection found wall patches
  enveloping known WC3 supports; overlap/bounds guards now reject them.
  Newly recovered supports do not inherit the old pocket fitter's confidence.
  One WC4 support is recovered; the wide lower WC3 support remains incomplete.
- The proposed third “rejected” state was not enabled as a generic depth veto:
  the available low-resolution evidence does not justify deleting unresolved
  small holds. Likewise, edge growth and depth-neck splitting are implemented
  and synthetically tested but contribute no successful additions/splits to the
  final photographic batch. Report these limitations instead of inventing
  positive cases.
- Final visual review: 6 better / 6 same / 7 worse, out of 19 palette entries.
  These are development-set judgments. No new physical-geometry accuracy score
  or held-out validation is claimed.
- Active neural weights total 97.734 MB (WebGPU) or 75.351 MB (WASM), including
  SlimSAM. Runtime/application/download/peak-memory budgets are distinct.
  The browser uses 34.306 MB FP32 DeepLSD, not the earlier 17 MB native package.
- Warm desktop model execution is fast; complete route stages remain above
  1.5 seconds. First-session SlimSAM time includes its normal network/cache
  loading. Actual phone/native measurements are still absent. The target is
  not declared achieved.
- Existing 24 geometry tests, 9 new tests, existing yellow and structure UI
  flows, new style/cache/offline/export checks, and all 19 controlled comparisons
  pass. Historical runners requiring out-of-scope images were not run.
  Full build succeeds; lint reports only existing warnings in unchanged files.

Model preparation writes only local ignored directories; optional research
cache reuse is read only. `node_modules` was made independent of the original
worktree before builds. Deliverables remain local; no deployment was performed.
