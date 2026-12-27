# Merged photographic cutouts

2026-10-21 · `cutout-merge` · strategy 2 main line (`fb28e3a`) with selected ideas from strategies 1 and 3. No deployment or push.

## Result and acceptance boundary

The pipeline extracts source photographs into separate volume and hold layers, fills bounded hold occlusions with smooth surrounding volume colour, and composites those layers in the F1 layout. Dark material automatically uses the paper theme. Normal bright routes retain charcoal. Both 原角度 and 正面 work with the same saved cutout: original-angle retains full-photo framing, frontal uses the existing route crop; neither invents a new 3-D camera view.

The final judgement is below, with four-panel evidence for every route. This remains a development-set evaluation, not measured segmentation accuracy, complete hold recall, independent user acceptance, or a production-ready phone implementation. There are three visual regressions versus strategy 2: yellow-real teal/pink and wall-red-blue green. Some clipped/neutral entries are not independently confirmed climbing routes. Source blur, chalk, logos, attached tape and difficult grey-on-grey boundaries remain.

[19-route overview](overview.png) · [yellow-volume close-up](yellow-volumes-closeup.png) · [machine-readable review](review.json).

## What was combined

- **Strategy 2:** same lightweight SlimSAM, photo-byte preparation cache, one embedding, independent automatic mask proposals, robust Lab ownership, containment tree and labelled colour fallbacks. Source pixels remain the visible holds and volumes.
- **Strategy 3:** separate lower volume / upper hold layers, photographed holds above the support, alpha-derived contact shadows, bounded occlusion underfill. The fill is four-neighbour harmonic colour continuation from visible surrounding material; it estimates smooth hidden colour/shading, not hidden texture. Same-colour faces and nested alternative masks are not erased as occluders. Only small differently coloured descendants, known removed small descendants, and foreign chromatic pixels within the proposed volume can trigger underfill. Large actual openings remain transparent. Chromatic colour-mask fallback supports require native boundary evidence above 0.70 and an enclosed route hold; their fallback provenance is explicit in each audit. The box-decoder patch, repeated crop encoders, depth and line models from strategy 3 were not imported.
- **Strategy 1:** material-purity and normalized perimeter/square-root-area checks reject contaminated/jagged proposals and break overlap ties. Normalization accounts for aspect ratio so a thin straight support is not rejected merely for being long. Low-chroma worn rim pixels can survive when adjacent source material corroborates them.

No whole branch was merged. No custom model was trained. No generated-image pixels, hand-traced masks, fixture-specific parameters, additional model weights, or new runtime dependencies were introduced. Evaluation scripts know the fixture names; production segmentation does not.

## Fixes and observed limits

**Rectangular frame:** the visible rectangle was the SVG photo-boundary frame, not a PNG alpha rectangle. Cutout art now omits that frame even when the card's frame option is set. Guided alpha also forces distant background to exactly zero. Matte outline/shadow derives only from object alpha.

**Dark material:** the renderer measures opaque cutout pixels; if over 22% have sRGB luma below 0.30 and no RGB channel at or above 128/255 (so saturated bright red is not mistaken for black) it selects paper for the whole card, detail view, thumbnail and share. This includes pink routes on black support volumes. This is an empirical readability rule, not a colour-name-only shortcut or a perceptual contrast guarantee.

**Neutral supports:** the old unconditional >5% rejection is gone. Boundary evidence, image-frame contact, contour complexity, and the area/containment of mounted chromatic material now gate large neutral proposals. A coarse 8×8 grid is supplemented by colour seeds, four outward surface probes, local 16×16 subdivisions around unsupported small holds, and residual colour-component probes for touching holds. Support-only proposals have predicted-IoU/stability gates of 0.72/0.82; grid/colour proposals retain 0.76/0.86. This recovered WC3's central narrow carrier and broad lower carrier in the delivered green route. The tiny horizontal support near the upper-right green cluster is still incomplete, and containment still cannot prove physical mounting.

**Wall-panel / underfill failures found during development:** an early permissive neutral gate admitted a WC3 wall panel. The final large-support test rejects that panel. An early underfill treated a same-colour volume face as a hold and erased yellow detail; the final logic preserves same-colour faces, with a regression test. Another intermediate run overfilled a whole dark volume because an inherited graphics-exclusion polygon covered it; an exclusion swallowing most of a confirmed object no longer deletes or fills the whole object; small incidental graphic spill is still removed. Text/logos can consequently remain. The final yellow close-up retains the four mounted yellow grips and the small worn rim feature on the right volume without the strategy-3 black notch. Pixel survival does not mean each grip is separately detected/editable.

**Edges and context:** cleanup uses crop-local two-source-pixel guided refinement instead of strategy 2's broad full-frame band, followed by the existing multilevel foreground estimator only for uncertain edges. Long, already straight volume rims can be simplified within 0.8 SAM-mask pixels only if long straight segments dominate and the mask difference stays below 8%; internal holes are restored. Curves are not deliberately polygonized and photographs are never replaced with vector hold shading. This still cannot guarantee crisp true boundaries at 256-pixel SAM resolution. Contact shadows and retained support photographs reduce floating green holds; they cannot repair the remaining missing carriers.

**Responsiveness and caching:** crop-local matte, foreground estimation, colour cleanup and underfill run in a dedicated worker. Main-thread canvas composition, assignment and sparse wall-line extraction remain. Preparation is cached by photo bytes for two photos; the real batch verifies repeat calls return the same prepared object. Colours reuse all prepared proposals and the single embedding. Cache version 2 prevents old strategy-2 cutouts being reused as merged output. No phone memory or thermal measurement was made.

## Evaluation and provenance

Exactly the same six corrected frontal photographs and 19 palette selections as the supplied strategies. No angled/side fixture was run. [inputs.json](inputs.json) hashes the actual corrected source pixels. Round-4 images are the established colour-first controlled baseline; the existing regression script checks them against `35065fa`. Strategy-2 comparison images are read directly from `fb28e3a`, not rerendered or modified. Other worktrees were only read.

Every `comparison.png` is **original corrected photo | round 4 | strategy 2 | merged**. The overview contains all 19 final cards. The yellow close-up uses the union of automatically detected large yellow masks, with its crop recorded in [yellow-volumes-crop.json](yellow-volumes-crop.json). No hand-selected extraction coordinates enter the app. Separate holds/volumes/alpha and registered inventory renders are reproducible ignored intermediates, retained locally for inspection. Committed comparisons, JSON and reports stay below the requested approximate 50 MB limit.

Verdicts weigh photographic fidelity, visible inventory, boundaries and readability together. “Same” denotes an inconclusive tradeoff. Speed is reported separately and does not turn a visually worse route into a better one. These fixtures informed the global rules; they are not held out. There are no ground-truth masks, precision/recall, IoU or alpha-error claims.

<!-- RESULTS_START -->
## Visual review

Versus **round 4: 13 better / 3 same / 3 worse**. Versus **strategy 2: 10 better / 6 same / 3 worse**. Subjective development-set review; speed excluded from these verdicts.

| Photo / route | vs round 4 | vs strategy 2 | Visible reason and remaining defect |
|---|---|---|---|
| [yellow-real / yellow](yellow-real/yellow/comparison.png) | better | same | Real inset faces, four mounted grips and the worn right-rim feature survive without the black notch; compared with strategy 2, tighter edges trade softness for visible waviness, so no clear net visual gain. |
| [yellow-real / green](yellow-real/green/comparison.png) | same | better | Paper makes the dark clipped green holds readable again; the tiny right-hand hold still lacks its grey carrier and the pale left false fragment remains, preventing a clear gain over round 4. |
| [yellow-real / teal](yellow-real/teal/comparison.png) | better | worse | Photographic curves beat the planar round-4 redraw, but the diagonal hold has a more notched dark lip than strategy 2; source sunlight and crop limits remain. |
| [yellow-real / pink](yellow-real/pink/comparison.png) | worse | worse | The clipped pink body retains photographic shading but develops conspicuous internal matte dropouts on its pale surface; both baselines are cleaner. |
| [yellow-real / grey](yellow-real/grey/comparison.png) | worse | same | The left carrier remains photographic with some occlusion colour filled, but the right neutral carrier is still absent and residual dark patches remain; ownership is not a confirmed grey route. |
| [wall-red-blue / pink](wall-red-blue/pink/comparison.png) | better | better | The upper black carrier and more full dark faces are visible on paper, anchoring the pink holds; lowest carriers and small fallback selections are still incomplete. |
| [wall-red-blue / green](wall-red-blue/green/comparison.png) | same | worse | The lower/right green bodies preserve real curves, but the long shaded left hold loses substantial dark material versus strategy 2; the round-4 tradeoff is inconclusive. |
| [wall-red-blue / blue](wall-red-blue/blue/comparison.png) | better | same | Actual blue pockets and rounded bodies remain preferable to invented facets; red supporting material is retained. Boundary fragments and partially occluded small blue holds keep the strategy-2 comparison inconclusive. |
| [wall-red-blue / black](wall-red-blue/black/comparison.png) | same | better | Paper and restored upper carriers greatly improve visibility versus strategy 2; dark wall/shadow fragments and pink-tinted remnants remain, so this is not a clean inventory improvement over round 4. |
| [wall-red-blue / red](wall-red-blue/red/comparison.png) | better | better | Real concave folds replace round-4 filled geometry, and more of the long lower red surface survives than in strategy 2; texture, clipped borders and tiny foreign remnants remain. |
| [wall-red-blue / teal](wall-red-blue/teal/comparison.png) | better | same | The clipped hemisphere keeps its real curvature instead of flat facets; outline differences from strategy 2 are minor and do not establish a net gain. |
| [wc-render-1 / teal](wc-render-1/teal/comparison.png) | better | same | Real cups and the lower touching cluster survive; both purple carriers are present, one via an explicit colour-mask fallback. Minor label-tail spill and contour roughness offset sharper edges versus strategy 2. |
| [wc-render-1 / purple](wc-render-1/purple/comparison.png) | better | better | Photographic concavities remain and smooth volume colour replaces the large foreign-hold hole on the lower wedge; paper improves dark-face separation. Small colour remnants and source texture remain. |
| [wc-render-2 / pink](wc-render-2/pink/comparison.png) | better | better | The pink disk retains its source surface and the black carriers are now readable on paper, providing clearer physical context; tiny pink selections still rely on fallback. |
| [wc-render-2 / black](wc-render-2/black/comparison.png) | better | better | Real curved silhouettes replace false faceting and separate clearly from paper; chalk and soft photographed boundaries remain. |
| [wc-render-3 / green](wc-render-3/green/comparison.png) | better | better | The narrow central carrier is recovered together with the broad lower support, anchoring formerly floating green holds without the wall-panel false positive; a tiny horizontal carrier and several edge details remain incomplete. |
| [wc-render-3 / black](wc-render-3/black/comparison.png) | worse | same | The ambiguous palette entry collapses to one wood-faced dark body on paper; green-tinted/rough regions remain and another earlier dark body is classified grey. Readability improves but ownership changes prevent a net gain. |
| [wc-render-3 / grey](wc-render-3/grey/comparison.png) | better | better | Central and broad lower support surfaces are now included with photographed shading, improving coverage over both baselines; neutral class boundaries, small green remnants and rough rims persist. |
| [wc-render-4 / red](wc-render-4/red/comparison.png) | better | better | Real rings and the upper grey carrier remain; the rectangular card frame and much of the attached tape tail are gone. The tiny red object on the orange stripe remains unresolved and some neutral ring centres are ambiguous. |

## Desktop timings and phone estimate

Apple M5 Pro, 48 GiB RAM, macOS 26.6.1, Chrome 155.0.8059.85, Node 24.19.0. Real hash-verified SlimSAM q8 WASM. One final serial observation per photo and per route, not repeated trials or a controlled benchmark. First photo includes model/runtime initialization. Downloads, DB writes, final SVG share rendering and evidence-panel assembly are excluded. Cleanup includes worker transfer, matte/colour/fill, canvas effects and PNG encoding. AMG includes prompt orchestration and interim assignment; final assignment/wall lines are separate.

| Photo | Grid + colour + support/residual prompts | Load/embed s | AMG s | Strategy 2 AMG s | Speedup | Final assignment s | Mean route cleanup s |
|---|---:|---:|---:|---:|---:|---:|---:|
| yellow-real | 64 + 10 + 112 | 1.60 | 5.81 | 8.80 | 1.51x | 0.12 | 0.21 |
| wall-red-blue | 64 + 22 + 106 | 0.97 | 5.87 | 9.33 | 1.59x | 0.24 | 0.32 |
| wc-render-1 | 64 + 10 + 48 | 0.98 | 3.92 | 10.34 | 2.64x | 0.23 | 0.14 |
| wc-render-2 | 64 + 5 + 26 | 0.97 | 3.11 | 10.05 | 3.23x | 0.10 | 0.06 |
| wc-render-3 | 64 + 12 + 86 | 0.99 | 5.20 | 11.20 | 2.15x | 0.31 | 0.14 |
| wc-render-4 | 64 + 7 + 25 | 0.94 | 3.04 | 9.93 | 3.26x | 0.10 | 0.13 |

AMG: **3.04–5.87 s/photo**, versus strategy 2's saved **8.80–11.20 s**. Aggregate six-photo AMG speedup: **2.21x**. This is a comparison with the supplied earlier run on the same machine, not simultaneous A/B trials; load/thermal variation is uncontrolled.

Preparation plus one route: **4.53–8.50 s**, median **7.63 s**. Subsequent colours reuse preparation; route cleanup alone is **0.035–0.657 s**, median **0.129 s**. All six preparation-cache identity checks passed. A bare 8x8 pass was faster but missed touching holds/supports; adaptive probes were retained to recover them.

**Phone estimate, not measured:** applying a speculative **3–6x** CPU/WASM multiplier gives about **13.6–51.0 s** for preparation plus a first route and **0.11–3.94 s** for cached-photo route cleanup. This assumes weights already available and broadly similar execution; it is not tied to a specific phone. Native acceleration, thermal limits, RAM and downloads are unmeasured.

## Verification

- `npm test`: **45/45 passed**. Regressions cover large-support boundedness, edge complexity, smooth occlusion fill, same-colour face preservation, adaptive paper and no cutout frame, plus existing alpha/foreground/geometry tests.
- Cutout artifact/provenance checks: **19/19**, including soft alpha, fully clear background, disjoint layer IDs and prompt accounting.
- Existing colour-first checks: **19/19**. Controlled round-4 regressions: **19/19** against `35065fa`.
- UI: detail, both modes sharing the same matte, 9:16 local share export, round4/cutout cache isolation and no page errors passed.
- Typecheck: passed; lint: passed with existing repository warnings; production build: passed with existing ineffective-dynamic-import warnings.

[Checks](checks.json), [UI checks](ui/checks.json), [verification](verification.json), [timings](timings.json). Passing software checks does not establish complete or accurate segmentation.

<!-- RESULTS_END -->

## Components, licences and model sizes

| Component | Source / licence | Size and use |
|---|---|---|
| Existing SlimSAM q8 | [authors](https://github.com/czg1225/SlimSAM), [Xenova conversion](https://huggingface.co/Xenova/slimsam-77-uniform), Apache-2.0 | Encoder 8,882,165 B + decoder 4,903,810 B = **13,785,975 B / 13.786 MB**. Exact revision, hashes and file sizes in [models.json](models.json), verified locally. |
| AMG approach | [SAM reference](https://github.com/facebookresearch/segment-anything/blob/main/segment_anything/automatic_mask_generator.py), Apache-2.0 | Independent grid/quality/stability/NMS implementation using the already integrated model. No extra weight. |
| Guided alpha | [He, Sun & Tang](https://people.csail.mit.edu/kaiming/eccv10/index.html) | Existing independent three-scalar-channel approximation, not the full RGB covariance version. No weight. |
| Foreground estimation | [PyMatting](https://github.com/pymatting/pymatting/blob/master/pymatting/foreground/estimate_foreground_ml.py), MIT | Existing TypeScript multilevel foreground/background solver. [Retained notice](licenses/PyMatting-MIT.txt). No Python runtime dependency. |
| Runtime | [Transformers.js](https://github.com/huggingface/transformers.js), Apache-2.0; [ONNX Runtime](https://github.com/microsoft/onnxruntime), MIT | Existing WASM backend. Runtime bytes, app code and image caches are additional to model size. |
| DA2 Small / DeepLSD | Existing local optional assets | **Not loaded or executed by cutout.** No additional MB justified or added. They remain in the repository's optional colour-first path and local build assets. |

Smooth local fill and mask straightening are ordinary numerical operations written in this branch. No restricted/noncommercial model or remote image service is involved. Pillow/NumPy live only in an ignored comparison-tool venv; shared `node_modules` was not reinstalled or modified. The production build may still copy the ignored optional models from `public/models`; 13.786 MB is active cutout weights, not the full packaged application.

## Remaining work

Neutral ownership is still ambiguous, including WC3's black entry and the clipped yellow-photo grey/green selections. Several small holds depend on colour fallback or survive only inside a parent photograph. Removing an object that has no separate mask/selection record cannot reliably remove only that object. Large masks can represent multiple touching physical volumes. The pink crescent can acquire false holes in pale material; the shaded green/teal edges can be over-trimmed. These are recorded as worse, not hidden by aggregate gains. Shading, labels, chalk and capture blur remain; underfill can flatten local lighting where a foreign hold is removed. Broad source texture is intentionally retained.

The next acceptance step is an independent wall set with labelled masks and measured phone latency/memory, not further per-fixture tuning. A higher-quality allowed small mask model may help boundaries, but was not added or benchmarked. There is no complete-recall, halo-free, native-mobile or sub-second promise.

## Reproduce locally

```sh
node tests/cutout-models.mjs
npm test
npm run typecheck
npm run lint
npm run build
./node_modules/.bin/vite build --config tests/vite.cutout.config.ts
./node_modules/.bin/vite preview --outDir .cutout-dist --host 127.0.0.1 --port 4298 --strictPort
# Separate shell, same worktree:
BASE=http://127.0.0.1:4298 BOULDER_MODEL_CACHE=.cutout-cache/slimsam npm run test:cutout
BASE=http://127.0.0.1:4298 BOULDER_MODEL_CACHE=.cutout-cache/slimsam node tests/cutout-ui.mjs
python3 -m venv .cutout-cache/venv
.cutout-cache/venv/bin/pip install pillow numpy
.cutout-cache/venv/bin/python cutout/make_comparisons.py
node tests/cutout-checks.mjs
node tests/colorfirst-checks.mjs
./node_modules/.bin/tsx tests/colorfirst-regression.ts
.cutout-cache/venv/bin/python cutout/finalize_report.py
```

The legacy `test:round3` browser batch contains prohibited wall-banana and is intentionally excluded. Its applicable core tests run under `npm test`. Tests export locally; no sharing/send action is invoked.
