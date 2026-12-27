# Round 2 — automatic volume and hold refinement

Completed locally on 2026-10-20. No deployment.

The two yellow volumes now have better aligned pockets, deeper measured inner faces, shared straight facet boundaries, and four distinct surface knobs with improved silhouettes. The six wall holds retain their chalked edges while excluding large cast shadows. All production geometry still comes from the photo and selected masks in the TypeScript worker; no traced coordinates, reference geometry, new model, or dependency was added.

## Correction to the requested support count

**The supplied photograph shows two yellow holds on the grey support, not three.** I inspected the full-resolution original, an enlarged original crop, the corrected photograph, and the final overlay. `concepts/data/orig.png` and `tests/fixtures/yellow-real.png` are byte-identical:

```text
SHA-256 fff7404b77edf9ed10dc9fc9d089b980b9001dcd9149e1fe500b304a39015a47
```

The [support close-up](grey-support-closeup.png) places the photograph, computed outlines, and rendered geometry side by side. Both visible yellow holds are present. The reference F1 card also depicts two. A third real-photo hold could not be substantiated, so no third shape was invented and no assertion was changed to require a false count.

Tracing the round 1 inputs found that colour detection already selected the pair as one connected mask containing white tape. SAM retained that selection; the worker split it into two material components and rendered them above the support. The two “add missed” taps in the old E2E changed neither the selection count nor the selected polygons. Those per-photo taps have been removed.

There **was** a general small-component problem: the old cleanup discarded components smaller than 16% of the largest hold. The cutoff is now 7%, with a total retained-area fallback. A new synthetic test contains **three differently sized holds joined by tape**, including a small third hold. Round 1 loses it; round 2 retains all three. This fixes the general failure without claiming that this photograph contains three.

## Images inspected

- Share cards: [charcoal 9:16](share-yellow-charcoal-9x16.png), [paper 9:16](share-yellow-paper-9x16.png).
- [Round 1 / round 2 comparison](compare-before-after.png), using the actual saved share cards.
- [Volume detail comparison](compare-volume-details.png), using the saved geometry at the same scale.
- [Full-photo overlay](QA-automatic-over-photo.png) and [volume overlay](QA-volume-overlay.png).
- [Grey support close-up](grey-support-closeup.png).
- [Six wall holds: photograph / overlay / geometry](wall-hold-audit.png).

Overlay legend: green = yellow hold silhouettes; magenta = yellow volume faces; cyan = grey support faces. The close-ups and comparisons are QA artifacts generated from computed geometry, never inputs to the app.

The audited inventory is **12 yellow holds: six on the wall, two on the grey support, four on the yellow volumes**. Each has one corresponding rendered shape. The two volumes and the support are additional shapes, giving 15 shapes overall. The neutral fitting near the upper edge of the right yellow volume is not rendered as a yellow hold.

## Algorithm changes

1. **Stronger knob evidence.** The minimum inferred knob radius is 5% of the square root of the volume area, rounded upwards. A proposal must have radial edge support in at least 22 of 32 samples and six of eight sectors, with combined coverage/strength at least 1.42. Existing material checks reject neutral logos. These are generic geometric/evidence limits, not a four-knob output cap.
2. **Score before suppressing.** Earlier circle proposals near a bolt or partial arc could suppress the real silhouette before its circumference was evaluated. Suppression now occurs after full scoring. This substantially enlarges and repositions the previously undersized left knob on the right volume. Small radii remain available for centre voting, independently of the stricter acceptance radius.
3. **Exclude only supported occluders.** Rejected circle candidates no longer erase pixels from facet fitting. Selected hold masks explicitly exclude occluded support pixels, and neutral supports skip same-material knob voting.
4. **Fit whole lines as well as vertices.** Pocket refinement moves a supporting line and intersects its neighbours, moving both shared corners together. This crosses shallow local optima that vertex-only refinement missed. Minimum edge-length ratios prevent a collapsed upper pocket edge.
5. **Separate floor from recessed walls.** The central region is no longer penalized as though the floor and its inner walls were one uniform plane. The second boundary uses signed contrast consistent with top-left light, distinguishing a bright lip from the floor boundary behind it. Independent measured offsets replace the old uniformly thin bevel clamp. Faces still share vertices and tile the outline.
6. **Preserve small-hold silhouettes.** A higher chroma quantile identifies hold material even when warm-grey shadows dominate a selection. Mounted masks exclude tape. Wall masks preserve selected bright chalk/highlight pixels and small neutral gaps inside the supported silhouette; substantial dark neutral lobes are removed. Low-chroma selections and insufficient material evidence retain their fallback. The existing smooth tone-band renderer is unchanged.

Geometry cache version is **5**. Colour palette detection, homography, SAM weights and route selection behaviour are unchanged.

## Validation

| Final check | Result |
| --- | --- |
| `npm run build` | Passed |
| `npx tsx --test tests/geo/*.test.ts` | 15/15 passed |
| `tests/e2e-yellow.mjs`, Metal | 17/17 passed |
| `tests/e2e-yellow.mjs`, forced SwiftShader | 17/17 passed |
| `tests/e2e-v2.mjs` | 11/11 passed |
| Stored-photo replay | Shapes and dot positions exactly match the saved worker output |
| `npm run lint` | Passed; existing repository warnings |
| `git diff --check` | Passed |

The real-photo regression checks the full hold inventory and both pockets across six pixel conditions: original decode, deterministic ±1 and ±2 channel rounding, darker/lighter variants, and JPEG re-encoding at quality 85. Every variant has exactly four volume knobs and twelve yellow holds. Synthetic coverage includes rotated yellow/blue/red/grey volumes, merged instances, planar/fallback supports, three unequal mounted holds, tape, cast shadows, chalk, neutral holds, tiny false knobs, neutral logos, invalid geometry and face-area conservation.

The new three-hold and tiny-knob cases were also run against an isolated round 1 checkout (`3b2afd2`, adapting the old function export name). They fail there with **2 instead of 3 holds** and **3 instead of 2 knobs**, respectively. Both pass on round 2. See [round 1 regression control](round1-regression.log).

Browser backend identity is recorded in each yellow report. The final runs used Apple Metal and **Google SwiftShader/Vulkan**, both on macOS. An actual Linux host was unavailable, so this is cross-backend and pixel-perturbation evidence, not a claim of a Linux execution. The exact reported fifth knob was not reproduced in the local round 1 replay of the SwiftShader capture; the new synthetic control does reproduce the underlying tiny-artifact acceptance problem.

There were no application console errors. SwiftShader emitted its normal `GPU stall due to ReadPixels` performance warnings.

The final native colour/SAM selection polygons also exactly match round 1, despite removal of the old hold taps; the refinements happen in geometry processing. See the [replay and selection check](replay-check.json).

Evidence: [unit log](unit.log), [pixel robustness results](robustness.json), [Metal E2E report](after/report-yellow.json), [SwiftShader E2E report](swiftshader/report-yellow.json), [v2 report](v2/report.json), [build log](build.log), [lint log](lint.log).

## Timings

Final local measurements on the real 1165 × 1490 corrected photo:

| Measurement | Metal | SwiftShader |
| --- | ---: | ---: |
| First geometry worker computation | 269 ms | 248 ms |
| First worker round trip | 274 ms | 254 ms |
| Warm worker computation | 219 ms | 194 ms |
| Main-thread geometry computation | 274 ms | 259 ms |
| Geometry at 4× CPU throttle | 876 ms | 790 ms |
| Decode + readback + geometry at 4× | **902 ms** | **816 ms** |
| Save to detail geometry | 818 ms | 819 ms |

The geometry path meets the sub-second target in this phone-speed proxy. CDP throttling applies to the main thread, so the throttled test calls the same computation there rather than pretending that it slows a worker. No physical-phone timing is claimed.

Cold share-preview availability remains 1,302 ms / 1,490 ms. SVG rasterization and PNG encoding are outside the geometry worker; some software-GPU share renders also exceed one second. This round improves the worker geometry, not every cold browser/UI operation.

## Remaining limits

- The grey support's planes are a bounded photometric approximation; cast illumination can still be mistaken for a physical facet. The overlays show that approximation.
- Knob silhouettes are circular estimates. The stronger size/evidence threshold can miss genuinely tiny, non-circular or weakly contrasted same-material knobs. Explicitly selected small holds are still rendered.
- Weak edges and substantial occlusion can still produce approximate pockets. The method targets convex inset volumes and keeps its broad-plane fallback for other shapes.
- Broadly merged objects, severe chalk coverage and very small components remain challenging. The tests cover this route and the existing/synthetic regressions, not all gyms.

## Changed files

- `src/lib/geo/volumes.ts` — knob filtering, candidate ordering, occlusion, joint line fitting, inner faces and hold-material cleanup.
- `src/lib/geo/compute.ts` — pass selected occluders and apply cleanup with mounted/wall distinctions.
- `src/lib/geo/types.ts` — cache version 5.
- `tests/geo/volumes.test.ts` — synthetic regressions.
- `tests/geo/real.test.ts` — real-pixel robustness regression.
- `tests/e2e-yellow.mjs` — automatic selection without hold taps; exact four-knob and full hold-inventory assertions; backend capture.
- `tests/browser.mjs` — optional forced SwiftShader.
- `tests/geo/replay.mjs` — wait for completed painting before capture.
- `tests/geo/qa.mjs` — reproducible overlays, close-ups and comparisons.
- `README.md` — updated algorithm, tests and photo inventory.
- `out-codex-2/` — saved cards, captures, test evidence and this report.

## Reproduce

```sh
npm run build
npm run preview -- --port 4173
```

With the preview running:

```sh
npx tsx --test tests/geo/*.test.ts
OUT=out-codex-2/after node tests/e2e-yellow.mjs
SWIFTSHADER=1 OUT=out-codex-2/swiftshader node tests/e2e-yellow.mjs
OUT=out-codex-2/v2 node tests/e2e-v2.mjs
node tests/geo/qa.mjs out-codex-2/after out-codex-2
```

Offline geometry replay:

```sh
node tests/geo/replay.mjs out-codex-2/after /tmp/boulder-round2-replay
```
