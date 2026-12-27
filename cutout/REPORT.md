# Strategy 2 — photographic route cutouts

2026-10-21 · `cutout-seg` · baseline: round 4 (`35065fa`), using the saved colour-first corrected photos and round-4 renders.

## Result and limits

This is an automatic, working cutout experiment, not production-quality segmentation. It preserves real cavities, bevels, bolts and mounted holds that vector reconstruction simplified. It does **not** meet the absolute requirement of every hold/support, no false positives and halo-free edges on every photo. Neutral supports, small dark objects, attached tape, chalk and low-contrast boundaries remain failure cases. See the per-route review below rather than treating a successful software test as evidence of perfect masks.

No models were trained, no generated image pixels were used, and no large reference model was added. New colour-selected routes use the photographic renderer. The existing geometry styles remain available for comparison. F1 charcoal is the cutout default; the existing paper option, 4:5/9:16 shares, thumbnails, and explicit user-authored start/top markers still work. No start/top role is inferred. “原角度” shows the full corrected-photo coordinate frame; “正面” uses the established route crop. Neither mode invents a new 3-D camera view.

## Method

1. Resize the already corrected source to at most 2048 px. Reuse the existing colour detector and its Lab ownership map, excluded graphics and blobs. Hash the photo bytes to cache preparation across colours.
2. Encode it once using the existing quantized SlimSAM. Query a colour-independent **16 × 16 grid**, eight independent prompts per decoder call. Keep candidates with predicted IoU ≥ **0.76**, stability ≥ **0.86** (logit thresholds ±1), and bounded area. These globally fixed thresholds are more permissive than the original ViT-H AMG defaults. They were developed on this test set, not validated on held-out walls.
3. Keep the connected object associated with a point, then suppress masks above **0.72 mask IoU**. This preserves small objects nested inside large ones. Add point prompts at colour blobs not adequately covered by a similarly sized proposal. All prompts share the same embedding. A photo-key guard rejects decoding against a changed embedding.
4. Assign masks by interior Lab medians, excluding extreme light/dark samples and preferentially using chromatic material when it dominates. Reconcile with detector ownership. Weakly coloured objects require native-pixel boundary evidence. Reject very broad neutral surfaces; neutral masks larger than 5% of the image are conservatively excluded. This avoids several wall-panel failures but can miss real large supports.
5. Build a containment tree using masks with enclosed holes filled **for containment only**. A parent must be at least 1.7 times the child area and contain over 78% of it. Different-colour ancestors are support candidates only if they carry selected-colour descendants. Remove isolated proposal families without colour-detector evidence. Mask union merges overlapping fragments without double opacity; node counts are **not physical hold counts**.
6. Explicitly label uncovered blobs as `colour-fallback`; no fallback is reported as successful SAM inference. At native image resolution, restrict colour growth to a narrow SAM neighbourhood, reject foreign hues, preserve low-chroma interior chalk, and exclude known graphics. This combines raster masks with a colour boundary cue; it never draws a replacement hold.
7. Refine the alpha with three scalar guided filters (R/G/B, averaged, ε=0.001), a resolution-scaled radius, and compact alpha support. This is a documented lightweight approximation to the full RGB covariance guided filter. It smooths edges but cannot recover missing object geometry.
8. Estimate foreground/background colours with a TypeScript adaptation of PyMatting’s multilevel regularized solver. Keep opaque pixels directly from the source; use estimated foreground in the soft edge band. Apply a small uniform RGB gain (0.96–1.06), preserving hue apart from clipping, and at most 28% chalk chroma push-back. Grey/neutral objects and support volumes bypass chalk recolouring. No texture inpainting or learned relighting is used.
9. Generate a thin outline and soft drop shadow from the matte, then embed the transparent PNG in the existing F1 SVG art transform. Reuse the existing sparse Hough wall-line extraction, capped at three lines. Detection and segmentation have no fixture names, hand-traced boundaries or per-photo coordinates.

## Supports as photos versus lines

`line-variant.png` is provided for yellow-real/yellow, wc-render-3/green and wc-render-4/red. Both variants share the same segmentation and cleanup; the line variant substitutes simple mask-derived support outlines for support photo pixels. These outlines describe observed silhouettes, not reconstructed planes.

The photographic support version is the default: it shows the actual grey support, face shading and mounted holds. The line version is visually quieter and avoids carrying dirty neutral texture, but loses physical form and can make the holds appear to float. Neither variant repairs an incorrect support association. Existing wall-line extraction can also mistake an illumination boundary for a seam.

## Components, sources and commercial licences

| Component | Source / role | Licence / shipped weight |
|---|---|---|
| SlimSAM-77 uniform q8 | [SlimSAM repository and paper](https://github.com/czg1225/SlimSAM), [existing Xenova ONNX conversion](https://huggingface.co/Xenova/slimsam-77-uniform) | Apache-2.0. Encoder **8,882,165 bytes** + prompt/mask decoder **4,903,810 bytes** = **13,785,975 bytes** (13.79 MB decimal). Same existing model, **0 additional model MB**. |
| AMG design | [Meta reference implementation](https://github.com/facebookresearch/segment-anything/blob/main/segment_anything/automatic_mask_generator.py) | Apache-2.0 reference; this implementation uses its grid/quality/stability/NMS approach with the differences above. No Python/Torch SAM dependency. |
| Guided filter | [He, Sun & Tang, ECCV 2010 / TPAMI 2013](https://people.csail.mit.edu/kaiming/eccv10/index.html), [OpenCV documentation](https://docs.opencv.org/4.x/da/d17/group__ximgproc__filters.html) | Independently implemented equations; no bundled OpenCV binary or weight. |
| Multilevel foreground estimation | [PyMatting implementation](https://github.com/pymatting/pymatting/blob/master/pymatting/foreground/estimate_foreground_ml.py), [project](https://pymatting.github.io/) | MIT. Adapted to TS, sequential Gauss–Seidel, nearest-neighbour pyramid; 10 iterations for small levels, 2 for large levels. Copyright/licence retained in `licenses/PyMatting-MIT.txt`. |
| Browser runtime | Existing Transformers.js + ONNX Runtime Web | Apache-2.0 / MIT respectively; existing dependencies. Model sizes above exclude runtime/WASM bytes and heap use. |
| Colour detector, material exclusions, card rendering and wall lines | Existing project code from rounds 1–4 / colour-first | Reused directly. The old knob detector remains in the geometry comparison; cutouts retain mounted-hold pixels without synthesizing knob geometry. |

The copied Depth Anything V2 Small and DeepLSD assets are **not invoked by the cutout path**. Their earlier geometric evidence remains in the unchanged comparison outputs. Light HQ-SAM, MobileSAM, EfficientSAM, SAM 2.1 and ViTMatte were not benchmarked here; no performance or quality claim is made for them. No restricted RMBG/EdgeSAM/DSINE/PlaneRCNN/Ultralytics component is used. `models.json` pins the exact existing SlimSAM revision, bytes and SHA-256s; the evaluation helper verifies all four files.

No npm dependencies were added or reinstalled. Pillow and NumPy were installed only in an ignored local Python venv for evidence-panel composition/probing; neither is a runtime dependency. TypeScript/Vite caches are directed into this worktree instead of the shared node_modules symlink.

## Evaluation protocol

Exactly the 19 palette entries from `colorfirst/review.json`, across yellow-real, wall-red-blue and wc-render-1…4. No wall-banana or angled/side-shot batch was run. Green/pink/teal entries clipped by the photo and black/grey palette samples are retained for comparability; they are not all independently confirmed climbing routes.

The source panels use `colorfirst/<wall>/photo.png`, including the prior user-style perspective correction and automatic screenshot crop. We do not insert new fixture coordinates. Baseline cards are the saved round-4 images on those same photos. `comparison.png` shows corrected source | round-4 card | cutout card. `inventory.png` additionally compares the full-photo views. `rgba.png` and `matte.png` permit close inspection; `audit.json` and compressed segment arrays record provenance. The yellow close-up crop is derived automatically from the large selected yellow masks; its box is recorded in `yellow-volumes-crop.json`.

Visual verdicts are subjective development-set review, not mask IoU, measured recall, a blind user study or a held-out benchmark. Tiny objects can survive inside a volume’s photo pixels without being separately detected. Thus the yellow close-up supports pixel preservation, not a claim that every mounted hold has an independently correct instance mask.

<!-- RESULTS_START -->
## Per-route visual verdicts

**11 better / 4 same / 4 worse** versus round 4. These judge shape fidelity, inclusion and cleanliness together; they are not accuracy scores.

| Photo / colour | Verdict | Visible evidence / remaining defect |
|---|---|---|
| [yellow-real / yellow](yellow-real/yellow/comparison.png) | better | Real pocket walls, bevels and mounted-hold pixels survive, including the small pale fitting on the right volume that round 4 omits. The grey carrier is retained. Soft edges and dirt remain. |
| [yellow-real / green](yellow-real/green/comparison.png) | worse | Partial neighbouring route: a pale false fragment persists and the grey carrier of the tiny green hold is missing. Very dark clipped edge holds are less legible. |
| [yellow-real / teal](yellow-real/teal/comparison.png) | better | The clipped vertical and diagonal bodies keep their actual curves and shading instead of planar slabs. The sunlight band is still visible; this is not relighting. |
| [yellow-real / pink](yellow-real/pink/comparison.png) | better | The cropped pink crescent follows the photograph and preserves its scoop. The adjacent teal body is excluded in the final run. The chalked lip is still soft. |
| [yellow-real / grey](yellow-real/grey/comparison.png) | worse | Neutral ownership differs materially from round 4: the left carrier is extracted, while the previously selected right grey body is absent. Foreign-hold removal leaves holes. Not a confirmed grey route. |
| [wall-red-blue / pink](wall-red-blue/pink/comparison.png) | same | Small pink selections and several real dark carriers remain. Their photographic faces are faithful but difficult to read on charcoal; tiny fallback objects and support edges are unresolved. |
| [wall-red-blue / green](wall-red-blue/green/comparison.png) | better | Clipped green forms retain smooth photographic surfaces and sensible silhouettes. This is only the visible fragment of a route. |
| [wall-red-blue / blue](wall-red-blue/blue/comparison.png) | better | Rounded blue bodies and small mounted blue holds retain real shape. Red carriers under blue holds are deliberately retained as differently coloured supports; they are not recoloured blue. Dark/soft boundary remnants remain. |
| [wall-red-blue / black](wall-red-blue/black/comparison.png) | worse | Very dark photographic faces lose readability and remain fragmented compared with the cleaner baseline. Neutral ownership is ambiguous; a grey edge fragment is still included. |
| [wall-red-blue / red](wall-red-blue/red/comparison.png) | better | Real concave gaps and separate red surfaces replace the large filled geometric wedge. The red sign is rejected in the final run. Tiny red fragments and worn texture remain. |
| [wall-red-blue / teal](wall-red-blue/teal/comparison.png) | better | The large clipped shell has its actual curved surface instead of faceted geometry. The photo crop still prevents full-body assessment. |
| [wc-render-1 / teal](wc-render-1/teal/comparison.png) | better | Actual round holds and concave cups replace false angular approximations; purple supports carrying teal holds are retained. Some very small mounted selections remain unresolved. |
| [wc-render-1 / purple](wc-render-1/purple/comparison.png) | same | The major purple volumes retain photographic faces, but the baseline already had clear planar structure. Removing foreign teal holds leaves transparent holes and the darker result is less clean. |
| [wc-render-2 / pink](wc-render-2/pink/comparison.png) | same | The large pink hold is faithful and the black carriers remain. Tiny pink detections still depend partly on colour fallback; no reliable inventory improvement is established. |
| [wc-render-2 / black](wc-render-2/black/comparison.png) | better | The actual curved black bodies replace the falsely faceted right-hand body. Chalk remains strongly visible and contrast on charcoal is low. |
| [wc-render-3 / green](wc-render-3/green/comparison.png) | better | The broad lower carrier and several real mounted-hold supports are recovered photographically. The large wall-panel false positive is gone. Some central sliver supports are missing, leaving small green holds floating. |
| [wc-render-3 / black](wc-render-3/black/comparison.png) | worse | The partial dark/wood-faced selections are fragmented and foreign-hold holes are conspicuous. This ambiguous neutral palette entry is not a separately confirmed black route. |
| [wc-render-3 / grey](wc-render-3/grey/comparison.png) | same | Real face shading replaces invented tones on the retained neutral bodies, but the selection is incomplete and the baseline has crisper plane edges. No clear net improvement. |
| [wc-render-4 / red](wc-render-4/red/comparison.png) | better | The real circular recesses, dual-material rings and upper grey carrier are preserved. Heavy chalk, a narrow attached tape tail and small boundary fragments remain; cleanup is visibly incomplete. |

## Measured desktop timing

Apple M5 Pro, headless Chrome, WASM/q8, warm verified model files. One full automatic run per photo, reused across colours. Shared-machine load varied; these are one-run measurements, not controlled benchmark medians. PNG export and comparison-panel assembly are excluded.

| Photo | Grid + extra prompts | Load/embed (s) | AMG (s) | Assignment + wall lines (s) | Mean cleanup per colour (s) |
|---|---:|---:|---:|---:|---:|
| yellow-real | 256 + 6 | 1.77 | 8.80 | 0.15 | 0.97 |
| wall-red-blue | 256 + 13 | 1.04 | 9.33 | 0.33 | 1.63 |
| wc-render-1 | 256 + 5 | 1.18 | 10.34 | 0.33 | 0.44 |
| wc-render-2 | 256 + 3 | 1.11 | 10.05 | 0.11 | 0.41 |
| wc-render-3 | 256 + 13 | 1.27 | 11.20 | 0.40 | 0.39 |
| wc-render-4 | 256 + 2 | 1.10 | 9.93 | 0.13 | 0.41 |

AMG ranged **8.80–11.20 s/photo**. First-route preparation plus cleanup ranged **11.94–13.78 s**. Only the first photo includes model initialization in the load/embed column. With the explicitly speculative 3–6× mobile-WASM multiplier, budget approximately **36–83 s** for a first route on a phone; no phone inference was measured. Dense 32×32 prompting would require four times as many grid queries.

## Verification

- `npm test`: **40/40 passed**, including existing geometry tests and new containment, NMS, connected-object, guided-alpha, foreground-decontamination and neutral-colour checks.
- `tests/cutout-checks.mjs`: **19/19** artifact/provenance/soft-alpha checks passed. These do not assert perfect recall or support correctness.
- Existing `tests/colorfirst-checks.mjs`: **19/19** passed. `tests/colorfirst-regression.ts`: **19 controlled comparisons** against `35065fa` passed.
- `tests/cutout-ui.mjs`: detail view, both modes, 9:16 share rendering, round4/cutout cache isolation and no page errors passed. Export was rendered locally; no share/send action was invoked.
- Typecheck, lint and production build passed. Lint retains existing repository warnings; Vite retains existing ineffective-dynamic-import warnings. No new runtime dependency.
- The historical `test:round3` batch was not invoked because it explicitly includes the prohibited wall-banana fixture. Its relevant core tests are included in `npm test`; the full requested six-photo/19-route batch is separate.

See `checks.json`, `ui/checks.json`, `timings.json`, and each route’s `audit.json`.


<!-- RESULTS_END -->

## Phone feasibility and next work

Desktop times below are actual browser measurements; phone numbers are estimates, not measurements. A conservative **3–6× desktop multiplier** for mobile WASM puts the current full 16×16 preparation and one route cleanup in the tens of seconds, too slow for an instant phone workflow. Native Core ML/ONNX acceleration could change that substantially; it has not been implemented or measured here.

The most direct improvement is a smaller colour-independent grid (8×8 = 64 prompts) plus the existing uncovered-colour probes, sharing one embedding across all route colours. Decoder work would fall to roughly one quarter plus probes; the quality/recall trade-off needs a fresh comparison. Native tile/ROI processing and moving the roughly one-second desktop cleanup off the UI thread would reduce responsiveness and memory problems. Full-frame RGB/alpha pyramids and the two-photo in-memory preparation cache are not a measured mobile memory budget. Cache misses still recompute AMG; final cutout cards are persisted through the existing geometry cache.

Do not train a custom model. Before shipping, test neutral-support boundaries on new gyms, obtain ground-truth masks, measure device latency/memory, and compare an allowed higher-quality small-mask model or crop refinement. Containment is insufficient proof of physical mounting, and deleting one object inside a larger grouped volume may still leave its pixels in that volume. Transparent holes left by foreign holds are preserved rather than filled with invented material. Attached tape and worn textures can survive; cleanup intentionally does not fabricate clean surfaces.

## Reproduce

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
```

The built harness avoids development HMR reloads during long audits. No deployment or push was performed.
