# Redraw round 2 plan

Written before implementation, 2026-10-21. Work only on `redraw`; preserve every previous `redraw/` artifact. No push or deployment.

## 1. Convex / concave form

Keep the existing TLS pocket proposal as a geometric hypothesis, not a decision. Add a separately audited form classifier: estimate dominant light from isolated small holds; sample robust luminance around the outer rim and the proposed inner edge; measure closed inset-edge support and shadow polarity. Combine independent geometry and lighting votes, with existing Depth Anything V2 Small q8 as a low-weight relative-depth vote when available. Depth alone cannot create a pocket. Require coherent inner-edge evidence and positive combined evidence; conflicting or weak evidence uses flat / mild convex form. Explicit confidence and reasons accompany each decision. Curved cavities use a smooth inner boundary rather than a polygonal hexagon. Preserve the existing yellow pockets only if they pass the same general gates.

## 2. Curves and folds

Measure straight-edge residual/support and curvature distribution on each SAM contour. Retain TLS facets for actual straight outlines with supported folds. Use mask-fitted smooth curves for organic or clipped curved bodies. Build two or three broad vector shading bands from robust, smoothed material-normalized image evidence, suppressing small chalk/bolt/highlight islands and unsupported external shadow transitions. Preserve coherent curved fold boundaries. All output remains SVG geometry, never embedded photo pixels.

## 3. Inventory, neutral ownership, false patches

Inspect proposal and containment evidence before changing detection. Retain separate supported neutral instances and recover bounded neutral candidates from the existing automatic support proposals / colour detector. Permit a neutral carrier to own multiple small route holds using containment or close boundary adjacency plus edge support. Keep black/grey material assignment robust to a wooden or illuminated face without treating all neutral objects as every route. Reject chromatic patches with insufficient material purity, weak independent boundaries, unstable masks or implausible thin/logo-like shapes. Record rejected/recovered masks and reasons; no photo names, route names or coordinates in production logic.

## 4. One paper background

Use the existing light beige paper theme for every redraw card, thumbnail, original-angle/front view and share export. Remove redraw's automatic colour switching and its background selector. Enforce the theme at SVG rendering so old saved charcoal preferences cannot reintroduce mixed backgrounds. Keep readable outlines, neutral tone separation and subtle contact shadows.

## 5. Edge quality and optional wear

Keep smooth antialiased SVG paths and consistent flat palette. Attempt small pale wear only when a bounded low-chroma region is attached to a real material edge and has enough evidence; omit uncertain chalk/reflection marks. Never infer start/top roles. Keep both viewing modes and local exports functioning.

## Regression and verification

- First capture hashes of all existing `redraw/` files. Never regenerate into that directory.
- Add synthetic tests for form votes (including conflicting depth, reversed lighting and shadow-only negatives), straight versus curved outlines, false-patch rejection and uniform paper.
- Add an automated real yellow fixture guard: two straight six-sided outer rims, pocket inner/floor faces, five grey base triangles with a single shared apex, four actual local-SAM mounted hold silhouettes on two parents, shape overlap and shadow/tone checks.
- Run all 19 specified routes in the actual browser inference harness. Use the same saved frontal photos/palette entries, and record first-route and cached colour-switch timings plus active model sizes/hashes.
- Inspect the 19 large original | strategy 2 | previous redraw | redraw2 comparisons and the yellow close-up; iterate on general failures. Compare saved round-4 panels separately for the report.
- Run `npm test`, `npm run typecheck`, build, artifact checks and UI checks. Verify old artifact hashes, then commit final evidence and honest better/same/worse judgments against all three baselines, with unresolved failures explicitly named.

## User update: tone comparison

The brief was amended during execution with the 13:35 tone-count request. Add selectable 3 / 4 / 5 body-tone levels, retaining default 3. Keep geometry and masks constant while changing the measured broad-band thresholds and planar face quantization. Use the existing palette endpoints plus an interpolated light-mid tone for 5. Deliver original | 3 | 4 | 5 panels for yellow-real yellow, wall-red-blue teal, wc-render-2 black and wc-render-4 red, including the yellow close-up. Exercise the actual saved preference, geometry cache and share preview in the UI check. A visual recommendation is not a user selection.
