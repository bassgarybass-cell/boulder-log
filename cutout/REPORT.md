# Strategy 3 — two photographic layers

2026-10-21 · branch `cutout-layer` · six frontal photographs / the same 19 colour-first routes.

## Result and limits

The app has an explicit **照片抠图** style. It cuts photographed pixels into separate hold and supporting-volume layers and composites them in the existing F1 layout. Both existing route/frontal framing and original-angle structure views, thumbnails, and share export use the raster layers. Start/top labels remain manual. No models were trained, and no image was generatively redrawn.

This is a working comparative experiment, **not a claim of perfect automatic detection or production-ready phone latency**. Photographic form is more faithful on many chromatic objects. Dark volumes, tiny rendered holds, clipped instances, logos, tape, and neutral wall/volume boundaries remain difficult. The report separates segmentation quality from card aesthetics; a nicer texture does not establish a complete hold inventory.

See [overview](overview.png), [yellow-volume closeup](yellow-volumes-closeup.png), and each route's `comparison.png`. The `comparison-art.png` files register all three panels to the same photo coordinates. `volume-comparison.png` tests the line-context alternative with exactly the same cleaned hold pixels.

## Method

1. **Reuse ownership and evidence.** The normal editor still supplies colour-first holds, SAM support proposals grown outward from holds, and automatically detected context volumes. Existing material cleanup, same-material knob detection, DA2 Small relief, and DeepLSD line evidence provide bounded seeds. A support can have a different colour from the route. Multiple mounted hold centres belong to the same support proposal.
2. **Hold layer.** Crop each automatic seed with 32% context (minimum 12 pixels), use a real box prompt, a safe interior positive, and outside negatives with SlimSAM q8. Inspect all three masks. Require seed coverage, bounded area, and colour agreement; otherwise retain the material mask and record a fallback. Logits are interpolated directly to photo resolution; large neutral interior regions matching the exterior wall are removed as openings, while small chalk marks are retained; final silhouettes are not reconstructed as vector paths.
3. **Volume layer.** For every bounded volume proposal, sample positives on its surface outward from its mounted holds; merge these prompts and use hold centres and outside wall points as negatives. Colour/area/seed agreement rejects uncontrolled wall growth. Known strongly supported planar rims can constrain neutral-volume mattes. Surface pixels keep their own photographed colour, including grey or differently coloured supports.
4. **Shared cleanup.** Generate a narrow automatic unknown band. Apply the RGB covariance guided filter, then the multi-level foreground/background colour solver. RGB gain and mild luminance compression preserve hue and photographed lighting. Chromatic holds receive restrained chalk chroma restoration; neutral objects do not. Volumes receive slightly softer contrast and 3% chroma reduction. There is no invented relighting, texture synthesis, or sharpened vector facet shading.
5. **Stacking without double cleanup.** Holds are solved first. Their alpha and a small edge margin are excluded from the volume foreground estimator. That estimator propagates nearby support colour **under the occluded holds only**; the upper photographed hold replaces it. This permitted underfill avoids a dark seam between independently antialiased mattes. Both layers get a faint alpha-derived outline and soft shadow, then stack background → volumes → holds. The separate `holds.png` / `volumes.png` make this inspectable.
6. **Card integration.** The same `GeoRoute` cache stores cropped transparent PNGs. Vector shapes are retained only as crop/marker anchors and optional wall-context lines. Cutout rendering does not draw their coloured paths. Existing perspective correction is reused; the “frontal” framing does not invent a 3-D rectification for an uncorrected input.

The app and batch call the same `cutoutRoute` implementation. Production code contains no fixture names, coordinates, tracing, or per-image parameter tables. The evaluation uses the previously corrected/cropped photos, so it does not introduce another manual correction. The yellow closeup is computed from the union of detected yellow-volume bounds.

## Important export finding

The installed Xenova SlimSAM decoder exports **points only**: its ONNX inputs have no `input_boxes`, and its prompt graph adds learned embeddings only for labels 0 and 1. Passing SAM's usual corner labels 2/3 without implementing their embeddings produced confidently wrong masks. The [Transformers SAM source](https://github.com/huggingface/transformers/blob/main/src/transformers/models/sam/modeling_sam.py) explicitly handles boxes separately.

`cutout/scripts/setup_sam_boxes.py` adds the two original pretrained corner embeddings and six ONNX nodes to that decoder. It verifies the original decoder hash, pretrained checkpoint hash, and identity of the existing point embeddings. This is an export correction, **not training or a custom learned model**. Original no-point padding is retained. The patched decoder replaces the original decoder at load time; patched bytes are not written into the upstream model's browser-cache key. Ordinary point-only editing can still use the original decoder if the optional asset is missing; cutout requires the corrected asset.

`sam-parity.json` checks exact equality of original vs patched point-prompt logits/scores and verifies that box labels activate the corner embeddings. `sam-box-export.json` records revisions, hashes, and file size. No large quality-reference model was shipped or used.

## Components, sources, licences, sizes

| Component | Source and licence | Shipped role / size |
|---|---|---|
| SlimSAM 77 uniform q8 | [Official repo](https://github.com/czg1225/SlimSAM), [paper](https://arxiv.org/abs/2312.05284), [Xenova ONNX](https://huggingface.co/Xenova/slimsam-77-uniform), [original pretrained weights](https://huggingface.co/nielsr/slimsam-77-uniform) — Apache-2.0 | Encoder 8,882,165 B + corrected decoder 4,906,557 B = **13.79 MB** decimal. Correction adds 2,747 B. |
| Depth Anything V2 Small | [Official model](https://huggingface.co/depth-anything/Depth-Anything-V2-Small), [paper](https://arxiv.org/abs/2406.09414) — Apache-2.0 for **Small** | Reused colour-first support/relief evidence. FP16 49,642,442 B; q8 fallback 27,258,801 B. One precision per backend. |
| DeepLSD | [Official repo / MIT licence](https://github.com/cvg/DeepLSD), [paper](https://arxiv.org/abs/2303.08393) | Reused dense line evidence, existing export 34,305,964 B. |
| RGB guided filter | [He, Sun, Tang: Guided Image Filtering](https://people.csail.mit.edu/kaiming/eccv10/index.html) | Independent TypeScript implementation of local-linear RGB equations. No learned weights or OpenCV dependency. |
| Fast multi-level foreground estimation | [PyMatting implementation](https://github.com/pymatting/pymatting/blob/master/pymatting/foreground/estimate_foreground_ml.py), [project](https://github.com/pymatting/pymatting) — MIT | Serial TypeScript adaptation; original regularization and pyramid iteration defaults retained. MIT attribution and full notice included in `src/lib/cutout/`. No Python runtime dependency in app. |
| Transformers.js / ONNX Runtime | [Transformers.js](https://github.com/huggingface/transformers.js) — Apache-2.0; [ONNX Runtime](https://github.com/microsoft/onnxruntime) — MIT | Existing worker/WASM runtime. No new JavaScript package installation. |

Total active weights including upstream depth + line evidence: **97.74 MB** with FP16 depth or **75.35 MB** with q8 depth, excluding ONNX runtime/configs. Both depth precisions are present in the local assets; a native package should select one. Calling this a “14 MB app” would be misleading. Model files remain git-ignored; setup is required on a fresh clone. Python `numpy`, `onnx`, and `safetensors` were installed only in this worktree's ignored export-tool venv, with versions recorded in `requirements-export.txt`. Contact-sheet tooling reuses the already installed Sharp dependency. The shared `node_modules` symlink was not reinstalled.

No Ultralytics, RMBG, EdgeSAM, DSINE, PlaneRCNN, training data, or noncommercial model is used.

## Evaluation provenance

- Inputs are the six colour-first persisted corrected/cropped photos and exact 19 selections, plus their stored actual DA2/DeepLSD fields. There is fresh SlimSAM crop inference for every evaluated instance, not mocked inference or hand-made masks.
- Round-4 cards come from the colour-first controlled baseline. `tests/colorfirst-regression.ts` checks those saved shapes against **commit `35065fa`** on identical photo pixels/selections. Registered `round4-art.png` removes only the card placement transform for aligned closeups; its shapes/shading are the verified round-4 outputs.
- `timings.json` labels current crop/cleanup measurements separately from inherited upstream preparation/evidence timings. It is not a new detector recall benchmark. There are no pixel ground-truth mattes for all routes.
- The known yellow inventory is twelve visible holds: six wall holds, two on the grey support, and four on the two yellow volumes. The harness checks those twelve upper layers, both yellow volumes, and the grey support. Merely passing that count is not proof of all boundary pixels being correct.

## Per-route visual review against round 4

Subjective inspection of the delivered registered triptychs: **10 better, 4 same, 5 worse**. “Better” means the combined photographed form/readability is preferable here, not validated pixel accuracy or detector recall. Count/layout can remain wrong even when shape rendering improves.

| Wall | Route | Verdict | Observed reason / remaining defect |
|---|---|---|---|
| yellow-real | [yellow](yellow-real/yellow/comparison.png) | **better** | The four inner mounted grips, pocket depth, and grey support are photographed rather than invented. A pale object/mark at the right volume rim is still excluded, leaving a small dark dropout; cleanup is not flawless. |
| yellow-real | [green](yellow-real/green/comparison.png) | **same** | The selected small/clipped green pieces remain sparse. Real support texture is preserved, but ownership and completeness do not clearly improve. |
| yellow-real | [teal](yellow-real/teal/comparison.png) | **better** | Rounded form and real surface shading survive on the two teal objects; upper object is clipped in the supplied crop. |
| yellow-real | [pink](yellow-real/pink/comparison.png) | **better** | The single pink grip retains its real rounded face and highlight; boundary is much less stylized. |
| yellow-real | [grey](yellow-real/grey/comparison.png) | **same** | Real structure replaces simplified tonal faces, but wall/volume material is ambiguous and photographed bolt/dirt texture remains. |
| wall-red-blue | [pink](wall-red-blue/pink/comparison.png) | **worse** | Black supporting volumes lose legibility on charcoal, retain logos, and some lower supports remain fragmented. Accurate pink pixels do not compensate. |
| wall-red-blue | [green](wall-red-blue/green/comparison.png) | **better** | Pale curved green holds preserve their actual thickness and lighting; a small support remains partial. |
| wall-red-blue | [blue](wall-red-blue/blue/comparison.png) | **better** | Blue rounded holds and red support surfaces preserve their true shapes and colours. Some support proposals are partial; black/neutral marks can remain. |
| wall-red-blue | [black](wall-red-blue/black/comparison.png) | **worse** | Severe dark/fragmented seeds, logos and low contrast remain. Photo fidelity cannot rescue incomplete neutral segmentation. |
| wall-red-blue | [red](wall-red-blue/red/comparison.png) | **better** | Planar red volumes retain real folds and rim depth rather than broad invented facets; clipped border objects and wear remain. |
| wall-red-blue | [teal](wall-red-blue/teal/comparison.png) | **better** | The large cropped hemisphere retains real curvature. The tiny mounted candidate is uncertain and uses fallback. |
| wc-render-1 | [teal](wc-render-1/teal/comparison.png) | **better** | Curved shells and differently coloured supports read closer to the source. Tiny material candidates are still unreliable; some use fallback. |
| wc-render-1 | [purple](wc-render-1/purple/comparison.png) | **better** | Real wedge contours and shading are less invented. Holes where non-route colours were removed and a tiny knob candidate need review. |
| wc-render-2 | [pink](wc-render-2/pink/comparison.png) | **same** | The main pink disk retains its source appearance, but tiny marks and dark support fragments remain; no clear complete-route improvement. |
| wc-render-2 | [black](wc-render-2/black/comparison.png) | **worse** | Real chalk and highlights remain, and dark holds become less readable against charcoal than the normalized round-4 illustration. |
| wc-render-3 | [green](wc-render-3/green/comparison.png) | **same** | Warm/neutral support colours are more faithful, but small grips and several narrow/partial volume seeds still prevent a reliable complete route. |
| wc-render-3 | [black](wc-render-3/black/comparison.png) | **worse** | A small neutral/wood-coloured fragment is retained as the selected dark route; this is not a convincing recovered volume. |
| wc-render-3 | [grey](wc-render-3/grey/comparison.png) | **worse** | Thin slivers and incomplete neutral supports persist; the photographed treatment exposes the poor masks more strongly. |
| wc-render-4 | [red](wc-render-4/red/comparison.png) | **better** | Photographed round/ring shapes and the grey support under the upper red grip are recovered. The orange-stripe foothold is still missing upstream; completeness is not solved. |

### Photo volumes versus support lines

All 19 routes have a `volume-comparison.png` ablation. Photo volumes are preferable for the yellow recessed volumes, curved teal/blue objects, and the grey support carrying the upper red grip in wc-render-4: the line alternative omits useful surface/depth evidence. Lines are cleaner and more legible for black supports under pink holds on wall-red-blue and some ambiguous wc-render-3 neutral supports. Neither display method repairs missing or false support proposals. Volume-only routes naturally lose nearly all information in the holds-plus-lines alternative. This is a visual tradeoff, not proof that one mode wins universally.


<!-- TIMING_REVIEW -->

<!-- VALIDATION_REVIEW -->

## Open problems / judgement

The two-layer direction is worth keeping as an explicit comparison style. It preserves real recessed volume interiors, curved holds, bolt positions, and the four mounted yellow grips without inventing facets. It also exposes flaws that a stylized illustration can hide: worn patches, manufacturer labels, capture blur, and imperfect seeds. Mild cleanup intentionally cannot remove all chalk/dirt without erasing real shape or fabricating texture.

Small neutral supports and same-colour mounted holds remain the hard cases. A good mask refiner cannot recover a support that upstream ownership never proposed. Grey-on-grey wall contact and clipped black volumes need better automatic proposal/edge evidence. Thin tape or tiny false colour blobs can survive a conservative fallback; a confident SAM score alone is not an accuracy guarantee. Missing/false instances must remain reviewable in the existing editor.

The lower layer uses bounded colour underfill only beneath known holds. This is an approximation to hidden support colour, not recovered hidden geometry. Separate physical shadows, material roughness and true illumination are not estimated. Very fine silhouettes and actual photographed blur limit final edge quality. Neither this fixture run nor desktop WASM timings establish phone latency, energy, memory, or generalization to other gyms.

A reasonable next step is to compare the three strategies on these same delivered artifacts, then choose which failure mode matters most. This branch does not claim that repeated crop encoding plus all upstream models is already the best native deployment architecture. Do not train a custom model to address these issues under the current scope.
