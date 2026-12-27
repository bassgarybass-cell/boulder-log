# Round 3 — multi-wall robustness and original-angle structure

Completed 2026-10-21, locally; no deployment or push.

Seven fixtures, **23 wall × colour outputs**, and real colour/SlimSAM/geometry workers. Every final result was visually inspected against its photograph, including the separate structural view. All 23 automated pipeline sanity checks pass. Visual review is more demanding: **13 usable route views / 10 with material remaining issues**, documented below. A visual “Pass” means the main route is readable and correctly placed; it does not certify exact facets, every tiny hold, or complete wall reconstruction.

[Final overview: every card paired with its structural view](overview.png) · [Detector-only before sheet](before-overview.png) · [Machine-readable visual review](visual-review.json) · [Pipeline checks](checks.json)

## What is saved

Each `<wall>/<colour>/` contains:

- `share-charcoal-9x16.png` (1080 × 1920) and `share.svg`.
- `qa-overlay.png`: route outlines/regions over the photo; support outlines are blue.
- `structure-original.png` (1080 × 1440) and `structure.svg`: full original camera extent, route shapes coloured, non-route volumes as line-work.
- `qa-structure.png`: the photo overlay plus cyan context/structural boundaries.
- `audit.png`: photo QA, card and structural view side by side.
- `geo-input.json`, `geo-output.json`, `supports-debug.json`: actual selected masks, support evidence and worker output.

Each wall has its cropped analysis `photo.png`, `detection.json`, and a wall-specific `overview.png`. `batch.json` records all routes and stage timings. Neutral palettes are rendered too: their existence is **not** proof of a separate climbing route (notably WC3 black/grey).

## General changes

1. Absolute Lab-material components supplement local background subtraction. Fixed-seed hue agreement, stroke thickness, interior shading, repeated-glyph tests, marker ink and floor filtering reject much of the paint/text/tape clutter. Low-chroma micro-fragments are suppressed. Volume classification uses the outer envelope so chalk/notches do not turn a pyramid into a soft hold.
2. The editor and harness share colour-to-hold conversion and SAM coverage guards. Actual multimask support probes recover neutral volumes, update the palette and hit-testing, and permit volume-only selection. An untouched selection may refresh after support discovery; manual deletions are preserved. Large neutral masks clipped by the frame are rejected as uncertain wall-plane supports.
3. Connected volume masks split at opposing concavities. Curvature uses contour evidence and robust straight-edge fit residuals; smooth rims get broad measured tone bands, while planar wedges retain straight faces. Actual curved arcs survive splitting. Knob recovery checks the dominant body colour against multiple samples inside a proposed knob, so a different route colour is not automatically repainted.
4. A bounded gradient/Hough pass extracts a few candidate panel/roof/floor lines. It masks objects, rejects broad high-contrast painted boundaries, deduplicates nearby lines, and limits the result to five. Long paired orange trims can supply one centre line only with cross-wall shading evidence. Non-route context uses silhouettes and planar edges without solid fills. This is **photo-perspective line-work, not a recovered 3D mesh**.
5. Detail/share offer `原角度` for uncorrected photos and `墙体` for already corrected photos. The structure mode retains the full photo extent and omits the t-nut grid. Cache version 6 includes persisted context. SAM embedding/decoding requests are serialized.
6. Share preview assets are bound to the exact mode/format/background signature. Final image inspection caught a stale route card briefly labelled as a structural preview during a mode switch; the old asset is now hidden immediately and cannot be exported under the new settings. The yellow UI test checks the actual exported pixels differ between route and structural modes.

No production algorithm reads fixture filenames, test rectangles, annotations, or per-photo coordinates. The only image-specific exclusion rectangles are test assertions in `tests/round3-checks.mjs`. The older yellow UI regression retains its existing manually specified correction corners; **all new batch views, including yellow-real, skip perspective correction**.

## Screenshot crop

All four phone screenshots are downscaled to at most 2048 px and cropped using full-width dark-row statistics: find the largest photo interval bounded by dark UI bands. The measured crop is `(x=0, y=276, width=942, height=943)` for these four files; those numbers are outputs, not constants in the algorithm. Status/navigation/caption/button areas are removed. The in-image “2/4–4/4” badges remain in the source photo but do not become route objects. Ordinary gym photos are unchanged apart from size normalization.

## Wall × colour visual audit

All rows pass the automated worker/palette/output checks. “Issue” below is a human visual finding, not a hidden test failure. Click a colour to inspect the complete triptych.

| Wall | Colour | Selected holds + volumes | Worker ms | Visual | Findings |
|---|---|---:|---:|---|---|
| wall-banana | [purple](wall-banana/purple/audit.png) | 8 + 0 | 470 | Pass | Readable right-side sequence; one small neutral backing remains approximate. |
| wall-banana | [pink](wall-banana/pink/audit.png) | 7 + 0 | 498 | Pass | Small pink holds remain separate, with the black wedges and blue lower support shown behind them. Floor tape is excluded. |
| wall-banana | [green](wall-banana/green/audit.png) | 7 + 1 | 499 | Pass | Right-side sequence retained; the low-chroma speck on the upper teal shell no longer creates a green hold/support. |
| wall-banana | [teal](wall-banana/teal/audit.png) | 5 + 1 | 539 | Pass | The two large shells and the touching lower round object are separated and curved. Minor chalk-edge fragments and support contours remain approximate. |
| wall-banana | [yellow](wall-banana/yellow/audit.png) | 5 + 2 | 458 | Issue | Small holds and outer disks are retained, but the touching central domes are still merged and over-faceted; an adjacent teal body is included as a neutral support. |
| wall-banana | [blue](wall-banana/blue/audit.png) | 3 + 3 | 597 | Pass | Main blue groups and the blue hold on the red support are retained. The false large wall-panel support at the right frame edge is removed. Some rounded edges remain angular. |
| wall-banana | [red](wall-banana/red/audit.png) | 0 + 1 | 446 | Pass | The cropped red wedge is planar. The differently coloured mounted hold is no longer repainted as an extra red knob. |
| wall-banana | [black](wall-banana/black/audit.png) | 0 + 4 | 460 | Pass | Four recovered black bodies use planar faces; lettering does not create knobs. Lower overlapping edges are approximate. |
| wall-red-blue | [pink](wall-red-blue/pink/audit.png) | 8 + 0 | 436 | Issue | Upper and middle pink holds are anchored to black supports, but the lowest black support is only partially recovered; a small lower hold/backing remains incomplete. |
| wall-red-blue | [green](wall-red-blue/green/audit.png) | 4 + 0 | 493 | Pass | Pale green holds on the left and the small pair on the right are retained. Left-edge objects are necessarily cropped; support geometry is approximate. |
| wall-red-blue | [blue](wall-red-blue/blue/audit.png) | 2 + 4 | 611 | Pass | The main blue sequence is readable, including mounted blue holds. Several rounded slopers are more angular than the photograph. |
| wall-red-blue | [black](wall-red-blue/black/audit.png) | 1 + 6 | 510 | Issue | True black wedges are recovered, but dark wall/shadow fragments near the red/blue junction and cropped teal object still enter this neutral palette. |
| wall-red-blue | [red](wall-red-blue/red/audit.png) | 0 + 4 | 450 | Issue | Red bodies remain planar, but the central touching chain is not fully separated; its convex envelope fills some gaps between individual volumes. |
| wall-red-blue | [teal](wall-red-blue/teal/audit.png) | 0 + 2 | 486 | Issue | The large frame-clipped teal object is retained, but the clipped curved silhouette is interpreted as planar. This is not a clean curved reconstruction. |
| wc-render-1 | [teal](wc-render-1/teal/audit.png) | 7 + 2 | 175 | Issue | Most rounded holds and their purple supports are retained. The upper hook is still too planar and tiny teal holds on the high purple pair are missed. |
| wc-render-1 | [purple](wc-render-1/purple/audit.png) | 2 + 3 | 181 | Pass | The main pyramids have straight faces after envelope-based classification. The lowest small triangular body still uses softer shading; thin adjacent material is incomplete. |
| wc-render-2 | [pink](wc-render-2/pink/audit.png) | 4 + 0 | 119 | Pass | Pink disk and small pink points retained with right-hand black support. START/10/25 tags and red tape are excluded; no roles are auto-assigned. |
| wc-render-2 | [black](wc-render-2/black/audit.png) | 3 + 1 | 124 | Pass | Five black sloper bodies retained with curved treatment on most; one narrow body remains more planar than the source. |
| wc-render-3 | [green](wc-render-3/green/audit.png) | 13 + 0 | 173 | Issue | Thirteen green selections retained and many grey supports found, but several supports are partial; the broad lower platform loses its middle, and some green points float. |
| wc-render-3 | [black](wc-render-3/black/audit.png) | 0 + 1 | 195 | Issue | This is shading on a grey/beige support, not a confirmed independent black route. The neutral palette splits that object and renders only fragments. |
| wc-render-3 | [grey](wc-render-3/grey/audit.png) | 0 + 5 | 186 | Issue | Several genuine neutral volumes are recovered, but the inventory is incomplete and some narrow volumes fragment. Beige/grey/shadow material is not consistently grouped. |
| wc-render-4 | [red](wc-render-4/red/audit.png) | 5 + 4 | 116 | Issue | Red spheres have curved shading and the low planar rail is retained. The upper grey support and the separate grey wedge are missing from the structural view; dual-tex recesses are simplified. |
| yellow-real | [yellow](yellow-real/yellow/audit.png) | 7 + 1 | 248 | Pass | Original angle: two planar inset volumes, four mounted knobs, six wall holds and two holds on the grey support. Ceiling/floor lines follow the camera perspective; the line selection remains sparse. |

Selection counts precede material splitting and knob recovery; they are not a manual ground-truth hold count. The corrected yellow fixture has a separately audited exact inventory.

## Performance and correctness evidence

The final batch uses real SlimSAM inference with a verified warm model cache. Geometry **including structural context/lines** takes **116–611 ms**, median **450 ms**. This meets both the <1 s worker assertion and the <1.5 s structural target on this laptop. The structural portion alone is 30–394 ms (median 262 ms); it is included in the total, not added twice.

| Wall | Colour detection ms | Embedding/model-ready ms | Neutral-support discovery ms | Whole preparation ms |
|---|---:|---:|---:|---:|
| wall-banana | 390 | 1668 | 2000 | 4098 |
| wall-red-blue | 366 | 886 | 880 | 2175 |
| wc-render-1 | 509 | 944 | 544 | 2044 |
| wc-render-2 | 409 | 950 | 125 | 1527 |
| wc-render-3 | 402 | 958 | 576 | 1981 |
| wc-render-4 | 352 | 950 | 265 | 1610 |
| yellow-real | 258 | 940 | 541 | 1827 |

Per-route refinement, support probing and worker round-trip times are also in `batch.json`. Model setup, mask refinement, SVG/PNG rasterization and UI export are **not** hidden inside the geometry budget. The first live download encountered `ERR_NETWORK_CHANGED` and stalls. Final tests prime the Cache API with original SlimSAM files whose SHA-256 hashes match publisher revision `5850ab45f587c112167512ffef949107115e26a0`, and serve the matching installed transformers.js ONNX runtime bytes instead of its CDN copy. No inference is mocked. The default test path still downloads normally; no model weights are committed.

The before sheet was deliberately captured with `SAM=0`, before the fixes. It demonstrates detector/palette failures (47 colour rows, including text/marker/wall colours), **not** a like-for-like inference or speed benchmark. Its second panel is photo QA, because the old pipeline had no structural line view.

## Validation

See [validation.json](validation.json) and `validation/` for exact final commands/results.

- `npm run build`: passes TypeScript and production build; existing mixed static/dynamic import notices remain.
- `npm run lint`: completes without errors; repository warnings are recorded in `validation/lint.log`.
- `npx tsx --test tests/geo/*.test.ts`: **21/21 pass**, including curved shells, ragged planar boundaries, foreign-colour knob rejection, screenshot crop, paint-vs-seam filtering, and the existing real yellow rounding/compression variants.
- `npm run test:round3`: **23/23 route sanity passes**, actual SAM on; expected chromatic palettes, forbidden text/sign/watermark/floor regions, screenshot crops, no automatic start/top, finite geometry, all exports, curved teal/red shells, planar black/red wedges, pink supports, original-yellow inventory and worker budgets.
- `tests/e2e-yellow.mjs`: **20/20 checks**, automatic selection, two inset yellow volumes, 12 real holds, grey support, tagging/editing, detail/photo/structure modes and share exports, including actual pixel changes on a mode switch. Corrected yellow shape geometry is exactly equal to round 2 after removing generated IDs; [comparison evidence](yellow-compatibility.json). The original-angle batch independently retains the same 6 wall + 2 support + 4 volume-hold inventory.
- `tests/e2e-v2.mjs`: **11/11 checks**, including eyedropper, palette selection, manual add/remove, tagging, saved/detail/list/share flows and the older photo fixtures. The test now compares the palette’s hold count directly; that field already excludes volumes.
- `tests/e2e-structure.mjs`: screenshot import/crop, volume-only grey selection and toggle, save, `原角度` detail, and 1080 × 1920 structural export pass.
- Yellow repeated with `SWIFTSHADER=1`: **20/20 checks**; the photographed inventory is retained. Software WebGL reports ReadPixels performance warnings; these are recorded separately from script errors.
- `git diff --check`: passes.

These browser tests use desktop Chrome with phone-sized viewports, not a physical iPhone or Safari. The yellow test’s 4× main-thread throttle is a proxy only: CDP throttling does not throttle the geometry worker. Its measurements are retained in the two yellow reports, rather than presented as device benchmarks.

## Remaining limitations

- **Touching/cropped volumes:** the central red chain and yellow domes can remain merged; convex fitting can bridge real gaps. A frame-clipped curve can look planar to the contour classifier. Upper WC1 sculpted holds also remain too angular in places.
- **Neutral supports:** grey/beige faces, cast shadows and wall panels are not reliably instance-separated. WC3 is the weakest result. WC4’s missing grey supports are a concrete failure of the structural objective, despite good red sphere rendering.
- **Wall structure:** confident lines are intentionally sparse. Some real plane breaks are missing; occasional mat seams/image boundaries remain. Context silhouettes/facets are approximate, especially where one mask spans several objects. No claim of complete 3D reconstruction is made.
- **Small material details:** some tiny holds, chalk-edge fragments and low-contrast mounted pieces remain ambiguous. Recovered knob tests cover the known yellow inventory and reject foreign colours, but are not a general proof of hold completeness.
- The audit labels are visual judgments on these seven fixtures, not measured recall/precision on an independent labelled dataset. Human review is still needed before treating the generated geometry as a faithful route diagram.

## Reproduce

```sh
npm run build
npm run lint
npx tsx --test tests/geo/*.test.ts
npm run test:round3
```

The round-3 runner builds an isolated `.batch-dist`, starts its own preview on port 4183, runs every detected palette entry, writes all artifacts, checks them and builds contact sheets. It stops its own preview afterwards. `OUT=/tmp/boulder-round3` keeps a fresh run separate from this committed review.

For app UI tests, start `npm run preview -- --port 4173` in another terminal, then:

```sh
OUT=/tmp/boulder-yellow node tests/e2e-yellow.mjs
OUT=/tmp/boulder-v2 node tests/e2e-v2.mjs
OUT=/tmp/boulder-structure node tests/e2e-structure.mjs
SWIFTSHADER=1 OUT=/tmp/boulder-yellow-software node tests/e2e-yellow.mjs
```

`BOULDER_MODEL_CACHE=/path/to/cache` is optional for all browser harnesses; see `tests/model-cache.mjs` and README for the four verified files. `CHROME_PATH` selects a browser. The batch-only diagnostic script accepts `BOULDER_WALL` / `BOULDER_COLOR`; these prefixed names avoid npm’s unrelated `COLOR` environment variable. `SAM=0` is diagnostic only and is rejected by the acceptance checker.
