# Redraw 2: form evidence, curves, recovered carriers and paper

2026-10-21 · branch `redraw` · local implementation and evaluation. No push, deployment or Vercel operation.

## Result and limits

The implementation, tests, all 19 route comparisons and the requested 3 / 4 / 5 tone experiment are delivered. The named false purple pockets, missing right grey carrier, lost second black volume and large false pink patch are addressed. The central WC4 ring preserves two visible openings instead of becoming a solid disc. Every redraw card uses the same beige paper.

**The visual goals are not completely met.** Yellow-real pink still lacks a clear scoop reading. Wall-red-blue red and WC3 compound neutral volumes have incomplete crease topology. The left WC4 bowl still loses its smaller opening; tiny objects remain missing; and some measured bands can contain illumination or chalk effects. This is an evaluated local improvement, not a general 3D reconstruction or user acceptance claim.

[Review gallery](index.html) · [19-card overview](overview.png) · [Yellow regression close-up](yellow-volumes-closeup.png) · [Tone comparisons](tones/index.html) · [Plan committed before implementation](PLAN.md).

## Goals 1–5

| Goal | Result | Evidence and limit |
|---|---|---|
| 1. Convex / concave | Named failures improved; general correctness partial | WC1 purple has zero accepted pockets. Its uncertain upper wedge keeps a flat straight outline; two lower wedges have supported apex facets. WC4's central ring has two vector openings. The smaller left opening remains lost. |
| 2. Curves / folds | Partial | Yellow-real teal now has a smooth rim and measured bands instead of a slab. Yellow-real pink remains too solid-looking. Wall-red-blue red retains more shading changes, but sharp folds remain soft. WC3 green/grey regress in planar readability. |
| 3. Recover / reject | Three named cases met; full inventory partial | The right yellow-real neutral carrier is recovered and owns its green hold. WC3 black selects two independent masks. Wall-red-blue pink proposal 69 is rejected for only 5.8% matching pink material; its genuine child remains. Other omissions and fragments persist. |
| 4. One beige background | Met | All 19 cards, thumbnails, both views and redraw share output use `#EEEBE4`. Old saved charcoal cannot override it. Redraw's background switch is hidden. Outlines and existing dark/neutral ramps keep objects readable. |
| 5. Edges / pixels / shadows / wear | Vector and yellow guards met; shadow isolation partial | SVG paths only, no photo pixels or automatic roles. All yellow invariants pass. Two pale marks are drawn on the right yellow volume, with two more on the left. Their appearance is detected, not semantically proven to be wear. Broad shadows can still influence curved bands. |

## Implementation

Strategy 2 still supplies the 8×8 automatic SlimSAM grid, colour/support probes and containment. Production logic has no fixture names, per-photo coordinates or hand tracing. No model was trained or new model family installed.

### Convex / concave votes

The round-4 TLS pocket fit is now a hypothesis. An independent classifier combines:

1. Dominant light direction from opposing samples on small isolated coloured grips. Sample count and directional agreement determine confidence; sparse evidence stays weak.
2. Native samples crossing the proposed inner edge. The local inward bright-rim response minus adjacent outer material removes much of the broad illumination gradient. Near/far polarity relative to light supplies the lighting vote. Known child masks are excluded.
3. Closed inner-edge coverage and inset consistency. Short bevels cannot count as six meaningful edges; edge lengths and inner/outer length-ratio spread reduce the geometry vote.
4. Existing DA2 Small q8 relative inverse depth: robust rim-versus-core difference, locally normalized. It contributes only 10%.

`score = 0.55 × polarity × lightConfidence + 0.35 × edgeCoverage × insetConsistency + 0.10 × depthVote`.

A pocket requires edge coverage ≥ 0.55, inset consistency ≥ 0.55, positive lighting evidence > 0.08 and score > 0.30. Depth alone cannot create a pocket. Opposing strong lighting prefers convex; unresolved planar proposals stay flat. These are heuristic confidences, **not calibrated probabilities**. Both yellow rims pass even though their coarse depth vote points the other way.

A whole-inner-region luminance comparison failed during development because broad illumination dominated it. The final version uses local cross-rim differences. This improves the tested case without establishing intrinsic-lighting separation.

WC4 wall-visible openings use a separate material test: a large coherent desaturated region matching the surrounding wall becomes an even-odd vector hole. That is observed 2D topology, not a depth-derived claim. Small chalk islands fail the area gate; larger ambiguous patches remain a limitation.

### Curves, masks and ownership

Surface classification uses TLS residuals and straight support relative to object size and SAM pixel uncertainty. Supported pockets/apexes retain straight edges. Curved or clipped unsupported bodies use smoothed splines from actual masks and broad measured shading bands. Masked smoothing, outlier rejection and minimum area suppress small bolt/chalk/specular islands. Uncertain rejected planar pockets retain a flat outline rather than photometric splashes. Some compound faceted masks are still misclassified or insufficiently reconstructed.

Neutral recovery requires a bounded stable SAM proposal, a contained coloured child, plausible complexity and native edge evidence. Very strong SAM confidence permits a lower contrast threshold for grey-on-grey boundaries; broad unstable wall proposals still fail. Ownership is rebuilt after filtering, with a narrow adjacency alternative requiring strong edges. WC3's second black body already had its own mask: robust dark-material assignment recovers it by reclassification, without inventing a split line.

Chromatic masks need whole-mask material purity. The rejected pink region had a pink-biased interior statistic but mostly dark carrier pixels. Thin implausible shapes, weak unstable masks and pale colour-only fallbacks have additional gates. These are conservative rules, not a trained tape/logo detector.

### Yellow regression guard

The real-input test regenerates production geometry at 3, 4 and 5 tones and compares it with the frozen previous redraw:

- Two straight six-sided outer rims, six-sided inner rims and six-sided floors; 13 regions per pocket.
- Outer vertex drift below 2 px; final drift is zero.
- Five grey base triangles sharing one apex, within 2 px of the baseline.
- Four actual local-SAM grips on two parents, smooth non-circular contours, lit/shaded regions and contact shadows. Final contour-mask IoU is 1.00 for each grip.

`tests/geo/redraw2-real.test.ts` exercises production geometry; `tests/redraw2-checks.ts` also checks browser artifacts. The close-up prints the guard result. Tone changes preserve topology; adjacent faces may share a fill at three levels while retaining their edge line.

## Nineteen-route review

Exactly the same six frontal photographs and 19 palette entries. No angled/side-photo batch was added. Each route has a **4320×2000** card comparison and **4000×1330** full-photo inventory comparison in the requested original | strategy 2 | previous redraw | redraw2 order. The yellow close-up is **4800×1280**, including its guard footer. Saved round-4 reference links are in the gallery.

Judgments are subjective development-set review at default 3 tones, balancing fidelity, inventory and clean vector form. Speed is excluded; “same” means an inconclusive tradeoff. Several neutral/clipped entries are not confirmed physical climbing routes.

<!-- REVIEW -->
Versus round 4: **12 better**, **6 same**, **1 worse**. Versus strategy 2: **3 better**, **11 same**, **5 worse**. Versus previous redraw: **9 better**, **8 same**, **2 worse**.

| Photo / colour | vs round 4 | vs strategy 2 | vs previous | Evidence / open defect |
|---|---|---|---|---|
| [yellow-real / yellow](yellow-real/yellow/comparison.png) | better | same | same | Both hexagons, thirteen pocket regions per volume, five grey apex faces and four real grip silhouettes are preserved. Pale edge marks are now drawn. The default three-tone reduction loses some subtle face separation; four tones is preferable in the optional comparison. |
| [yellow-real / green](yellow-real/green/comparison.png) | better | better | better | The right neutral carrier now owns its small green hold. Clipped green objects remain readable on paper. The pale false selection at upper left still survives. |
| [yellow-real / teal](yellow-real/teal/comparison.png) | better | same | better | The tall clipped body has a smooth rim and measured curved bands instead of a flat slab. Broad photographic illumination still affects these bands; the scoop is not a recovered 3D surface. |
| [yellow-real / pink](yellow-real/pink/comparison.png) | same | worse | same | Measured curved bands replace the generic inset silhouette, but the crescent still reads too much like a solid shallow form. Strategy 2 describes the recess more faithfully. |
| [yellow-real / grey](yellow-real/grey/comparison.png) | better | better | better | Both neutral bodies are present. The recovered right body has its actual bounded contour, but its internal crease is still drawn as broad smooth shading rather than a fully resolved planar ridge. |
| [wall-red-blue / pink](wall-red-blue/pink/comparison.png) | same | same | better | The large false pink patch is rejected and its genuine small pink child remains. The dark carrier is drawn neutral. Some tiny selections and carrier fragments remain uncertain. |
| [wall-red-blue / green](wall-red-blue/green/comparison.png) | better | same | same | Curved clipped outlines remain intact. Measured bands follow the large lobes; no clear net improvement over the previous redraw on this route. |
| [wall-red-blue / blue](wall-red-blue/blue/comparison.png) | better | same | same | Same selected outlines and separated lobes; broad measured bands replace generic bands. Some touching objects remain merged, and neutral supporting red material is a deliberate colour convention. |
| [wall-red-blue / black](wall-red-blue/black/comparison.png) | same | better | same | Paper keeps black material readable and broad bands show some folds. False neutral wall fragments at the lower right remain, so inventory is not a clear improvement. |
| [wall-red-blue / red](wall-red-blue/red/comparison.png) | same | worse | better | The large concave mask and its actual shading changes are retained rather than rendered as uniformly inset copies. The multi-wedge crease structure is still too smooth, and some bands may describe illumination. |
| [wall-red-blue / teal](wall-red-blue/teal/comparison.png) | better | same | better | The clipped shell now has broad curved shading from the actual surface. The small lower fragment is still separate. Four tones describes the rounded shell more clearly than the three-tone default. |
| [wc-render-1 / teal](wc-render-1/teal/comparison.png) | better | worse | same | The smooth organic objects keep their outlines and more measured tonal variation. The upper cup is still partly polygonal and the lower touching cluster keeps an artificial seam; strategy 2 retains better recess information. |
| [wc-render-1 / purple](wc-render-1/purple/comparison.png) | worse | worse | better | No false pockets survive. The top wedge falls back to a flat straight outline when the evidence conflicts; two lower wedges have supported apex facets. Correct full plane topology remains unresolved. |
| [wc-render-2 / pink](wc-render-2/pink/comparison.png) | same | same | same | The large saturated pink selection remains almost flat, with two neutral carriers. Tiny pink inventory is still incomplete. No clear overall change in fidelity. |
| [wc-render-2 / black](wc-render-2/black/comparison.png) | better | same | same | Curved outlines remain readable with measured three-tone shading. Joined black bodies and residual chalk-driven variations persist; four tones improves depth but does not fix segmentation. |
| [wc-render-3 / green](wc-render-3/green/comparison.png) | better | worse | worse | Middle and lower neutral carriers remain, but the broad lower body loses some previous planar readability under smooth bands. Support inclusion is stronger than round 4; face reconstruction remains worse than the photo cutout. |
| [wc-render-3 / black](wc-render-3/black/comparison.png) | better | same | better | Two separate dark-bodied volumes are now selected: the second was previously labelled grey. Their independent masks are preserved; no artificial split line was added. |
| [wc-render-3 / grey](wc-render-3/grey/comparison.png) | same | same | worse | Reassigning the genuinely dark upper volume to black is consistent, but some larger neutral surfaces are softer and flatter than the previous redraw. The broad lower compound remains unresolved. |
| [wc-render-4 / red](wc-render-4/red/comparison.png) | better | same | better | The central large ring has two vector openings and reads as a ring rather than a convex disc. The left bowl still loses its small opening, the nearby isolated neutral piece is missing, and the small tape fragment survives. |
<!-- END REVIEW -->

## Tone-count update

[The four-route comparison](tones/index.html) covers yellow-real yellow, wall-red-blue teal, WC2 black and WC4 red, with a [yellow close-up](tones/yellow-volumes-closeup.png). Original | 3 | 4 | 5 uses identical masks, geometry and scale. Large full-photo panels are 4800×1580 and card panels 4320×2000.

**Default remains 3.** The app offers `明暗层次` 3 / 4 / 5. The saved choice participates in the geometry cache and survives editing. Body-fill counts exclude outline/bolt ink and pale wear. Three uses highlight/base/deep shadow; four restores the intermediate shadow; five adds a light-mid interpolated from the existing highlight/base palette. Facets still receive one measured flat fill each. Small or uniform objects need not use every available tone.

The previous renderer already had a four-entry ramp and sometimes used all four; its common broad silhouette fallback used three bands. The new option makes body-tone count explicit.

My visual preference is **4 overall**, without changing the default:

| Route | Preference | Observation |
|---|---|---|
| Yellow-real yellow | 4 | Separates pocket walls and bevels better than 3. Five adds little at card scale and more small tone islands on grips. |
| Wall-red-blue teal | 4; 5 also useful | Extra shadow separation makes the hemisphere rounder. Five gives more progression but increases striping. |
| WC2 black | 4 | Helps distinguish dark curved sides. Five adds little on small objects and can emphasize chalk variation. |
| WC4 red | 4 | Fuller bowls/shell without the extra patchwork of 5. No tone setting fixes the missing left opening. |

## Timings

Frozen production harness, local Chrome on the same Apple desktop environment, WASM/q8. SlimSAM is primed from verified existing files; the first depth pass includes local model loading/runtime initialization. Serial photos, single observations under shared-machine load, not benchmark medians or phone measurements.

First-route time sums source preparation, colour/SAM, inventory/light/detail work, depth and initial geometry. Cached colour-switch measurements cover geometry only, excluding rasterization, IndexedDB and UI scheduling. Evidence serialization/composition is excluded. All final measurements use fresh inference, not diagnostic replay.

<!-- TIMINGS -->
| Photo | SAM embed/init s | AMG s | Inventory + detail s | Depth s | First route s | Cached colour geometry ms |
|---|---:|---:|---:|---:|---:|---:|
| yellow-real | 1.70 | 6.19 | 2.20 | 1.14 | 11.96 | 37.9–266.8 |
| wall-red-blue | 1.03 | 5.96 | 1.21 | 0.52 | 9.53 | 64.9–131.8 |
| wc-render-1 | 0.95 | 3.63 | 0.07 | 0.68 | 6.04 | 79.6–95.0 |
| wc-render-2 | 0.96 | 3.10 | 0.03 | 0.69 | 5.18 | 14.9–27.2 |
| wc-render-3 | 0.96 | 5.17 | 0.08 | 0.69 | 7.63 | 21.4–124.8 |
| wc-render-4 | 0.91 | 3.13 | 0.04 | 0.69 | 5.28 | 139.1–139.1 |

First route **5.18–11.96 s**, median **6.84 s**. Cached geometry **14.9–266.8 ms**. All six preparation identity checks passed; cache lookup **0.53–2.89 ms**. [Full timings](timings.json).
<!-- END TIMINGS -->

## Model sizes and licences

Pinned hashes and sizes are verified in [models.json](models.json):

- SlimSAM q8 encoder **8,882,165 B** + decoder **4,903,810 B** = **13,785,975 B**.
- Existing DA2 Small q8 **27,258,801 B**, revision `4472b7362082ad9968fee890ca0f1e5aca36b93d`.
- Active total **41,044,776 B (41.045 MB decimal)**. No new weights were installed. Redraw2 loads neither DeepLSD nor fp16 depth. Missing depth is audited and falls back to image-only evidence.

Both [SlimSAM's model card](https://huggingface.co/Xenova/slimsam-77-uniform) and [DA2 Small's ONNX model card](https://huggingface.co/onnx-community/depth-anything-v2-small) declare Apache-2.0, checked during this run. Existing runtime licences are unchanged. Weight size excludes runtime/WASM, images, embeddings and caches. The build still copies existing optional public models, so active weights are not the whole distribution size. Native-phone latency, peak memory and energy use were not measured.

## Verification and open problems

- `npm test`: **53/53 passed**. Coverage includes conflicting form votes, depth-only negatives, light direction, straight/curved classification, patch rejection, apertures, paper enforcement, tone counts and real yellow regression at all three settings.
- Typecheck, build, lint and `git diff --check`: passed. Lint retains existing repository warnings; build retains existing static/dynamic import notices. Logs: [validation/](validation/).
- Browser batch: **19/19**, finite vector paths, no embedded photo pixels, inferred roles or photo frame; paper and default 3 throughout. [Checks](checks.json).
- Actual saved UI route: both pockets, four grip masks, five support faces; 原角度 / 正面 share the same contours; old charcoal overridden by paper; tone preference exercised; local 9:16 export and round4/redraw cache switching; no page errors. [UI checks](ui/checks.json), [detail](ui/detail-frontal.png), [5-tone preview](ui/share-5-tones.png).
- **265 previous `redraw/` files** retain their pre-work SHA-256 hashes. No previous output was regenerated or overwritten. [Frozen hashes](baseline-hashes.json), [inputs](inputs.json).

The guards prove stated invariants, not correctness of every surface. Unsupported creases, merged bodies, missed small apertures/holds, false neutral wall fragments and residual illumination/chalk influence remain. There is no held-out accuracy claim and no user selection of a new tone default.

## Reproduce locally

```sh
npm test
npm run typecheck
npm run build
./node_modules/.bin/vite build --config tests/vite.redraw2.config.ts
./node_modules/.bin/vite preview --config tests/vite.redraw2.config.ts --host 127.0.0.1 --port 4304 --strictPort
# Another terminal, with the existing verified model files:
BASE=http://127.0.0.1:4304 BOULDER_MODEL_CACHE=.cutout-cache/slimsam npm run test:redraw2
BASE=http://127.0.0.1:4304 npm run test:redraw2:tones
BASE=http://127.0.0.1:4304 BOULDER_MODEL_CACHE=.cutout-cache/slimsam npm run test:redraw2:ui
.cutout-cache/venv/bin/python redraw2/make_comparisons.py
npm run test:redraw2:checks
.cutout-cache/venv/bin/python redraw2/make_comparisons.py
.cutout-cache/venv/bin/python redraw2/make_tones.py
.cutout-cache/venv/bin/python redraw2/finalize_report.py
```

The second composition pass adds the guard footer after checks exist. Python needs Pillow. `REPLAY=1` is available for geometry diagnostics from saved inputs; final timing evidence uses fresh inference. Output defaults target `redraw2/`. Fixture IDs occur only in evaluation code and assertions.
