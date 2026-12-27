# Strategy C: lines first, with an actual native-mobile feasibility test

**Decision: keep raw DeepLSD as the strongest small structural-line component. Do not ship the tested shadow-removal → SAM → face-graph stack as an automatic solution. None of the tested automatic pipelines reconstructs the annotated grey support’s five faces and consistently selects the wall folds.**

This is a completed experiment, not a claim that the reconstruction problem is solved. All five requested detectors ran on all seven images, with three illumination variants: **105 detector/image/illumination runs**. I inspected the original images, all seven method contact sheets, all seven final result sheets, and enlarged grey-support comparisons. The supplied annotation was used only in evaluation.

The later native-app constraint supersedes the browser-only requirement. I exported and **executed** DeepLSD and EfficientSAM components through Core ML on this Mac. The best line component is **17.2 MB** in its tested FP16 Core ML package. There was no iPhone or Android device measurement and no deployment.

## Open the evidence

- [All seven images and output links](results/INDEX.md)
- [Grey support: detector-by-detector enlarged comparison](research/evaluation/grey-detector-comparison.jpg)
- [Annotation registered to the original photo](research/grey-annotation-registration.png)
- [Yellow image: full method contact sheet](results/yellow-real/yellow-real-contact-sheet.jpg)
- [Yellow image: final reference reconstruction](results/yellow-real/yellow-real-result-sheet.jpg)
- [Compact native-component reconstruction](results/native/yellow-real/yellow-real-result-sheet.jpg)
- [Raw Core ML DeepLSD lines](results/yellow-real/deeplsd-coreml.png)
- [Machine-readable evaluation](research/evaluation/grey-metrics.json), [line metrics CSV](research/evaluation/grey-lines.csv), [source revisions and checkpoint hashes](research/sources.json)

Every `results/<image>/` directory contains `<image>-structure.png` with the photo overlay and charcoal view side by side, `<image>-faces.png`, separate photo/charcoal PNGs, a contact sheet, a result sheet, and `structure.json`. These are explicitly **proposals**, including their visible failures.

## What actually ran

Hardware: Apple M5 Pro, 48 GiB RAM, macOS 26.6.1. Python 3.11.17 virtual environment; PyTorch 2.8.0; six CPU threads; MPS for the supported learned models. Final dependency versions are in [requirements-lock.txt](experiments/requirements-lock.txt).

All inputs retain their original files. The four screenshots were cropped automatically to `(0, 354, 1206, 1560)` before resizing. Their embedded slide-number badge remains part of the photograph and is handled as an artifact, separately from app chrome. Working images have a maximum side of 768 px; the tall yellow photograph becomes 353 × 768. Crop transforms and original SHA-256 hashes are in [the input manifest](results/inputs/manifest.json).

| Component | Actual configuration |
|---|---|
| LSD | OpenCV 4.13 `LSD_REFINE_STD`, working resolution, CPU |
| ELSED | Official C++ source, default detector settings, working resolution, CPU; compiled locally against OpenCV core/imgproc |
| DeepLSD | Official MegaDepth checkpoint; distance/angle inference plus `pytlsd`; normal filtering, gradient threshold 3; padding to multiples of 16; no Ceres refinement |
| HAWPv3 | Official ImageNet checkpoint; upstream grayscale 512 × 512 inference and coordinate restoration; score ≥ 0.05 |
| SOLD2 | Kornia 0.8.3 implementation with its official pretrained checkpoint; longest side 512, padding to 64; **200-junction cap**; CPU |
| ShadowFormer | Official ISTD+ checkpoint, longest side 640; **automatic heuristic shadow mask**, not a learned mask or ground truth |
| Retinex control | Smooth luminance-envelope normalization with bounded gain |
| EfficientSAM-Ti | Official 10.22 M parameter model; one 1024² encoder pass; automatic point grids; three mask candidates per point |
| SAM 2.1 tiny | Official checkpoint; 24 × 24 automatic point grid; predicted IoU ≥ 0.70, stability ≥ 0.85 |
| Artifact filtering | Local Apple Vision OCR boxes, padding, and generic area/shape/color heuristics |
| Geometry | Detector agreement, endpoint snapping, intersection noding, planar polygonization, finite/infinite vanishing-point RANSAC |

SOLD2 first failed on MPS because `aten::unique_dim` is unsupported in this PyTorch build. All 21 SOLD2 comparisons subsequently completed on CPU. Its 200-junction cap and lower resolution make these **bounded deployment experiments**, not a reproduction of the paper’s benchmark ranking.

EfficientSAM ablations included a strict 20 × 20 run on yellow, a looser 24 × 24 run on all images, a 12 × 12 run on all images, and four overlapping 12 × 12 tiles on yellow. SAM 2 tiny ran on all seven images. This is not an exhaustive sweep of every checkpoint, threshold, or segmentation model.

## Grey support: measured result

I digitized the five outer vertices and common apex from the red annotation. SIFT registration to the original photograph produced **86 RANSAC inliers from 107 matches**. The annotation is approximate, and the apex is partly occluded by holds.

The line metric samples 100 points along each of the ten reference edges: five boundary edges and five spokes. A match needs distance ≤ 3 working pixels and orientation difference ≤ 10°. “Edges recovered” means at least 60% of that edge is covered. “ROI precision” measures predicted line samples within the support region that agree with a reference edge. A separately digitized cast-shadow segment tests the specific false split. These are **single-image diagnostics**, not generalization accuracy or five-face correctness.

| Detector/input | True-edge coverage | Edges recovered / 10 | ROI edge precision | False shadow probe covered |
|---|---:|---:|---:|---:|
| LSD / raw | 79.4% | 8 | 74.6% | 100% |
| ELSED / raw | 83.0% | 8 | 81.2% | 100% |
| **DeepLSD / raw** | **89.3%** | **9** | **99.0%** | **0%** |
| DeepLSD / Retinex | 89.2% | 9 | 99.0% | 0% |
| DeepLSD / ShadowFormer | 73.1% | 8 | 84.5% | 0% |
| **DeepLSD / Core ML FP16** | **89.3%** | **9** | **99.0%** | **0%** |
| HAWPv3 / raw | 54.4% | 5 | 73.3% | 100% |
| SOLD2 / raw | 10.0% | 1 | 93.8% | 0% |

High precision with one recovered edge, as with SOLD2, is insufficient. Likewise, DeepLSD’s nine edges do not establish the missing occluded junction or a correct closed topology.

The segmentation stage is another substantial bottleneck:

| Automatic segmentation on yellow | Best grey-support mask IoU |
|---|---:|
| EfficientSAM strict 20 × 20 | 0.0034 |
| EfficientSAM looser 24 × 24 | **0.3480** |
| EfficientSAM 12 × 12 | 0.0039 |
| EfficientSAM four tiles | 0.0036 |
| SAM 2.1 tiny 24 × 24 | 0.0000 |

The best mask is only part of the support. The full reference graph splits that partial region into **two proposed faces**, not the required five. The compact pipeline and SAM 2 pipeline do not identify the support as a whole object. Values near zero mean a different object happens to overlap a few pixels.

I also removed SAM entirely and ran a smaller **DeepLSD → bounded line extension → polygonization** alternative. With 8 px and 12 px completion gaps, the grey support still does not become the correct five-face graph; increasing completion creates other spurious closed regions. See [8 px](results/linegraph-deeplsd-raw-gap8/yellow-real/yellow-real-result-sheet.jpg) and [12 px](results/linegraph-deeplsd-raw-gap12/yellow-real/yellow-real-result-sheet.jpg). The geometry test can produce five cells from a complete synthetic fan, so the implementation is capable of representing five faces; it does not force that count onto this photograph.

**The simplest automatic pipeline that gets both the five grey faces and the wall folds right was not found.** The smallest defensible product direction is raw DeepLSD proposals plus explicit junction/edge correction. Correcting the ambiguous topology would be a user-assisted mode; it is not included in the automatic success figures and no manual tracing is disguised as inference.

## Visual assessment across all seven images

The counts below describe emitted proposals, **not correctly reconstructed objects or planes**. They are from the full reference pipeline with EfficientSAM 24 × 24.

| Image | Object proposals / polygonal face cells / wall lines | What worked | What failed |
|---|---|---|---|
| yellow-real | 11 / 15 / 6 | Both yellow pocket-volume outer silhouettes; some lower side faces; floor-contact segment | Grey support incomplete; pocket recesses not reconstructed; cast-shadow boundary and ceiling geometry survive |
| wall-banana | 18 / 17 / 14 | Several teal/yellow curved silhouettes remain smooth; some red/black facets; logo/watermark glyphs excluded | A large teal bowl is missed; curved bowls become flat silhouettes rather than 3D surfaces; paint stripe, ceiling and mat seams contaminate structure |
| wall-red-blue | 30 / 33 / 14 | Several red volume facets and large blue shapes; warning-sign text excluded | Painted white regions become objects; ceiling beams and floor seams survive; black-volume topology incomplete |
| wc-render-1 | 12 / 18 / 9 | Purple wedges and some teal silhouettes; parts of wall boundary/floor | Left fold region is over-split; background strips become polygons; incomplete volume topology |
| wc-render-2 | 6 / 0 / 7 | Main black curved holds remain silhouettes; much of the orange stripe is rejected | Spurious horizontal wall lines; no planar-volume result to validate |
| wc-render-3 | 7 / 17 / 14 | Portions of central fold directions and several small triangular objects | Important facets missing; false splits; upper-right background rectangle retained |
| wc-render-4 | 9 / 5 / 6 | Round red silhouettes are not triangulated; two grey objects are localized | Grey objects do not receive reliable physical face decomposition; unnecessary panel/floor lines remain |

Specific requested judgments:

- **Grey five faces: fail.**
- **Yellow hex pockets: partial outer geometry, fail on the full pocket-face topology.**
- **Teal half-spheres: partial silhouette success; some are missed.** A smooth outline is not a recovered hemisphere, and the curve classifier is heuristic.
- **Wall folds and floor: partial.** The prototype confuses paint boundaries, panel joints, ceiling beams and mat seams with the desired small set of folds.
- **No text/sign/tape/watermark artifacts: partial.** OCR removes many glyph-derived proposals. It does not reliably remove sign frames, printed/painted boundaries, callout tails, or background rectangles. Text still visible in a photo-overlay PNG is original photo content, not regenerated geometry.

SAM does not distinguish a hold, a volume, a painted region, and a planar face. Consequently some large holds are included among object proposals. This is a remaining semantic failure, not a completed “structure first, holds second” product integration.

## What the shadow experiment establishes

ShadowFormer requires a mask. The implemented automatic mask compares local luminance with a bright envelope and rejects highly saturated regions. It often marks darker material and real face shading, and often marks only the boundary of a broad shadow. This is visible in every contact sheet. The experiment evaluates **this end-to-end automatic mask + restoration combination**, not an oracle-mask ShadowFormer upper bound.

On yellow, restoration weakens real creases as well as the unwanted shadow. On the black/white gym walls it substantially changes dark surfaces and can create halos. Retinex changes contrast but does not disambiguate geometry from illumination. Agreement between detectors, or persistence across these transformations, is therefore **not calibrated structural confidence**.

Raw DeepLSD is the better local result. Making shadow removal mandatory before detection is not supported by this experiment.

## Research and licensing

I checked official repositories, implementation code, model links, and papers. The following distinguishes methods actually executed from research screening. Repository licenses and source/checkpoint hashes are preserved locally; code-license compatibility alone is not a blanket license grant for every linked asset.

| Method | Research finding and licensing | Run here? |
|---|---|---|
| [DeepLSD](https://github.com/cvg/DeepLSD), [CVPR 2023 paper](https://arxiv.org/html/2212.07766v2) | Learned distance/angle fields feed a classical detector. The project explicitly releases **both models and code under MIT**. Suitable small line foundation; no semantic shadow/fold guarantee. | Yes; PyTorch and Core ML |
| [ELSED](https://github.com/iago-suarez/ELSED), [paper](https://arxiv.org/pdf/2108.03144) | Fast local segment growth with gap handling; **Apache-2.0**. Excellent native C++ baseline; responds to shadows and paint too. | Yes |
| [OpenCV LSD](https://docs.opencv.org/4.13.0/db/d73/classcv_1_1LineSegmentDetector.html), [pytlsd](https://github.com/cvg/pytlsd) | Used the current OpenCV implementation and MIT `pytlsd`, not an old AGPL LSD distribution. OpenCV is Apache-2.0 with the relevant implementation notices. | Yes |
| [HAWPv3](https://github.com/cherubicXN/hawp), [paper](https://arxiv.org/pdf/2210.12971) | Learned wireframe/junction binding; **MIT repository**. Its connected output is attractive, but the tested model bridges unrelated image features and follows the cast shadow. A separate checkpoint-specific grant was not identified. | Yes |
| [SOLD2](https://github.com/cvg/SOLD2), [CVPR 2021 paper](https://arxiv.org/html/2104.03362v2) | Self-supervised junction/line detection and occlusion-aware description/matching. **MIT upstream**, **Apache-2.0 Kornia** implementation. The descriptor/matching machinery offers little benefit for this single-image card. | Yes, bounded CPU configuration |
| [EfficientSAM](https://github.com/yformer/EfficientSAM), [CVPR 2024 paper](https://arxiv.org/html/2312.00863v1), [author model card](https://huggingface.co/yunyangx/EfficientSAM) | Small promptable segmentation; **Apache-2.0**. Official ONNX export exists. It does not predict physical faces. Automatic sampling is much more work than a single prompt. | Yes; PyTorch, ONNX Runtime and Core ML |
| [SAM 2](https://github.com/facebookresearch/sam2) | **Apache-2.0 code and checkpoints**. Tested tiny 2.1, not large. More capacity did not improve this automatic-mask configuration. | Yes, tiny only |
| [ShadowFormer](https://github.com/GuoLanqing/ShadowFormer), [AAAI 2023 paper](https://arxiv.org/abs/2302.01650) | Compact mask-conditioned restoration; **MIT code**, separate checkpoint license not explicit in the checked release. Needs reliable mask generation. | Yes |
| [Intrinsic / ordinal and colorful shading](https://github.com/compphoto/Intrinsic) | Research-only/academic-use terms and patent notice; unsuitable as the default commercial dependency despite relevant intrinsic-decomposition research. | Screened, excluded |
| [HomoFormer](https://github.com/jiexiaou/HomoFormer) | Relevant CVPR 2024 shadow restoration; no clear repository license found in the checked root. Cannot assume commercial permission. | Screened |
| [DenseSR](https://github.com/VanLinLin/DenseSR) | MIT project code, but a multi-model stack with separate DINO/depth-model terms; some depth variants impose noncommercial conditions. Additional models and resolution costs conflict with simplicity. | Screened |
| [Stable shadow-removal diffusion paper](https://openaccess.thecvf.com/content/CVPR2025/papers/Xu_Detail-Preserving_Latent_Diffusion_for_Stable_Shadow_Removal_CVPR_2025_paper.pdf) | Relevant quality-reference direction; diffusion/base-model dependencies and runtime make it unsuitable as the recommended on-device pipeline. | Screened, not benchmarked |

There is no claim to have exhaustively identified the globally optimal 2026 method. The ranking below is based on these actual inputs, commercial feasibility, and deployment complexity.

The Python graph prototype uses [Shapely under BSD-3-Clause](https://github.com/shapely/shapely/blob/main/LICENSE.txt) and its [LGPL GEOS dependency](https://libgeos.org/). A native distribution must account for that dependency's license or replace the polygonization implementation. Apple Vision/Core ML are platform frameworks; their execution here does not make the whole prototype a permissively licensed, already-packaged mobile SDK.

## Size, native feasibility, and measured latency

Sizes are decimal MB. Checkpoints can include optimizer/training state; they are not the same as deployable inference weights. Parameter counts were read from loaded models.

| Component | Parameters | Download / estimated FP16 parameter bytes | Native status; expected phone behavior |
|---|---:|---:|---|
| ELSED | 0 | 0 model MB | Native C++ already compiled; no conversion needed. Plausibly tens of milliseconds at this resolution; phone measurement pending. |
| LSD | 0 | 0 model MB | Native OpenCV C++; no conversion needed. Plausibly tens to low hundreds of milliseconds; phone measurement pending. |
| **DeepLSD** | **8.56 M** | **102.9 / 17.1 MB**; actual Core ML package **17.2 MB** | **Core ML converted and executed.** CPU `pytlsd` postprocessing remains necessary. A sub-2-second recent-phone budget is plausible, not measured. Android ONNX/TFLite conversion was not validated. |
| HAWPv3 | 11.73 M | 47.3 / 23.5 MB | Weight size fits; dynamic proposal/junction parsing needs a native port or split graph. No Core ML/TFLite artifact validated. Sub-2-second whole pipeline remains uncertain. |
| SOLD2 | 9.46 M | 146.5 / 18.9 MB | Weight size fits, but pairwise candidate/refinement processing is awkward; no native conversion validated. Not a good latency bet relative to DeepLSD. |
| ShadowFormer | 11.37 M | 137.2 / 22.7 MB | Weight size fits; attention/window operations and a shadow detector add integration work. No native export validated; phone budget uncertain, quality already insufficient here. |
| **EfficientSAM-Ti** | **10.22 M** | **41.0 / 20.4 MB** | **ONNX and Core ML executed.** Fixed-shape exported ONNX totals **44.2 MB**; Core ML totals **55.8 MB**, including expanded constants. Single-prompt use is much cheaper than automatic grids. Full-grid <2 seconds on a phone remains unverified. |
| SAM 2.1 tiny | 38.96 M | 156.0 / 77.9 MB | FP16 parameter size could fit the updated limit, but this automatic-grid workload is slower and worse on the target support. Reference only here; no phone conversion validated. |

Planning expectations above are engineering judgments, not device benchmarks. They do not certify the requested <1–2 s target. Runtime memory, thermal behavior, camera decode, OCR, and first-load costs also need device testing.

After the exploratory runs, I ran **one warm-up followed by three serial timed calls** on two representative inputs. These are median milliseconds; MPS timers synchronize before/after inference. Model loading, disk IO and rendering are excluded.

| Component | Device | yellow-real, 353 × 768 | wc-render-3, 768 × 768 |
|---|---|---:|---:|
| LSD | CPU | 8.13 | 14.34 |
| ELSED | CPU | 2.11 | 2.00 |
| DeepLSD | MPS | 91.11 | 174.62 |
| HAWPv3 | MPS | 54.27 | 52.85 |
| SOLD2 | CPU | 382.78 | 604.72 |
| ShadowFormer + automatic hint | MPS | 167.89 | 365.52 |
| EfficientSAM 12 × 12 | MPS | 614.80 | 699.38 |
| EfficientSAM 24 × 24 | MPS | 2197.97 | 2537.01 |

[Raw warm-run samples](research/evaluation/warm-latency.json) preserve all three values. Model-specific resizing still differs as documented above, so this is not an equal-resolution paper benchmark. The contact sheets retain original exploratory timings, including cold calls: the first HAWPv3 call took 6.38 s and model loading took 66 s during first-use library initialization.

The native tests are stronger deployment evidence:

- **DeepLSD Core ML + CPU line extraction:** 60–103 ms per image on this Mac, after loading, at fixed 768² padding. The grey edge metric remains unchanged. FP16 distance-field mean absolute error is 0.0041 px; angle error must be interpreted modulo π. Output segment counts can change with padding and numerical thresholds.
- **EfficientSAM Core ML, full 12 × 12 automatic grid:** 254–407 ms per image on this Mac, including resize, encoder, nine decoder batches, mask filtering and NMS. Model loading was 611 ms. The two packages total 55.8 MB; no claim about actual ANE placement is made.
- Across the 133 PyTorch masks in the 12 × 12 runs, **132 had a corresponding Core ML mask with IoU ≥ 0.95**; median best-mask IoU was 0.99986. One mask fell to 0.764. This is numerical pipeline agreement, not semantic accuracy.
- Export wrappers reproduce their corresponding PyTorch encoder/decoder exactly before conversion. ONNX Runtime CPU tests passed with small numerical differences. Core ML FP16 decoder logits have larger local differences, so the full-mask comparison above matters more than simply asserting export success.
- Compact graph postprocessing takes roughly 38–211 ms per image in the recorded optimized Python runs. This is not a native C++ port measurement.

Actual export code and evidence: [EfficientSAM export](experiments/export_mobile.py), [DeepLSD export](experiments/export_deeplsd.py), [full Core ML mask execution](experiments/native_sam.py), [export errors and final parity results](research/evaluation/mobile-export.json), [DeepLSD native measurements](research/evaluation/deeplsd-coreml.json), [full-grid measurements](research/evaluation/coreml-full-grid.json).

The first Core ML attempt failed on bicubic positional interpolation and an integer conversion under NumPy 2.4. The working exporter precomputes the fixed positional embedding exactly and pins NumPy 2.2.6. The original failure record is retained. Exported packages are local build artifacts under `research/build/mobile/`, regenerated by the scripts rather than committed as large binaries.

For Android, [ONNX Runtime Mobile](https://onnxruntime.ai/docs/tutorials/mobile/) provides CPU/XNNPACK and accelerator execution providers, but support and graph partitioning must be measured. The [official model usability checker](https://onnxruntime.ai/docs/tutorials/mobile/helpers/model-usability-checker.html) was run on EfficientSAM ONNX components; it did not justify assuming efficient full acceleration. Direct Core ML conversion was therefore tested separately. No TFLite conversion or Android run is claimed.

For a browser fallback, ELSED/LSD via WASM is the simple route. EfficientSAM ONNX can be investigated with ONNX Runtime Web/WebGPU, but this experiment did not validate browser operator coverage or phone-browser performance. These models are not automatically transformers.js pipelines. No cloud service is required for the recommended on-device components, and no invented server-cost estimate substitutes for a device benchmark.

## Ranking: observed quality × simplicity/native feasibility

This is an ordinal engineering ranking, not an invented numerical score.

1. **Raw DeepLSD + explicit structural correction:** best measured grey-edge evidence, commercially usable code/weights, actual 17.2 MB Core ML export. Recommended foundation. Still requires resolving topology and selecting folds; the correction UI is a proposed product mode, not implemented or counted as automatic success.
2. **ELSED/LSD + explicit correction:** simplest model-free alternative and very fast. The crucial shadow edge is retained, making automatic use unsafe for this card style.
3. **DeepLSD + optional EfficientSAM interactive masks:** useful for object silhouettes after a user points to an object. Combined tested Core ML packages total about 73.0 MB. Automatic mask sampling did not solve the grey support; interactive use was not evaluated as a success case.
4. **EfficientSAM 12 × 12 + classical consensus:** actual compact automatic prototype and native components provided. Fast on this Mac, but loses the support and physical-face semantics.
5. **Full five-detector + ShadowFormer + EfficientSAM reference stack:** more complete proposals in some images, substantially more dependencies and false structure. Worse grey geometry than raw DeepLSD. Not the mobile recommendation.
6. **HAWPv3 or SOLD2 as the main replacement; SAM 2 tiny automatic masks:** no observed quality/complexity advantage for this task. Keep only as comparison evidence.

The next quality improvement would need domain-specific supervision or additional evidence: distinguishing folds from shadows/paint, recognizing complete volumes through hold occlusion, and validating physical junction topology. A larger generic model is not demonstrated to solve those problems here.

## Prototype and reproduction

The existing application heuristic was not replaced because the automatic quality gate failed. No production code, wallet, external service, deployment, or other worktree was changed.

Prepare the local experiment environment and pinned assets:

```sh
sh experiments/setup.sh reference
sh experiments/run_all.sh mps
```

The setup script creates a local Python 3.11 venv via a local `uv` bootstrap if needed, installs pinned dependencies, checks source revisions and checkpoint SHA-256 hashes, builds `pytlsd`/ELSED, and compiles the optional macOS Vision OCR helper. It requires a working C/C++ toolchain; Swift/Apple Vision and Core ML checks are macOS-specific. The complete source checkout is used for the reproducible OpenCV build.

Run the compact prototype on another image:

```sh
.venv/bin/python experiments/run.py tests/fixtures/wc-render-4.png \
  --screenshot --device mps --output research/build/my-photo
```

Omit `--screenshot` for an ordinary photograph; use `--device cpu` if MPS is unavailable. This command was actually smoke-tested on a fresh output directory. It creates the required structure/faces PNGs, JSON geometry, and contact sheets. On a platform without the OCR helper, text exclusion is absent rather than silently replaced by a different OCR model.

Reproduce the native conversions and all-image execution:

```sh
.venv/bin/python experiments/export_mobile.py
.venv/bin/python experiments/native_sam.py
.venv/bin/python experiments/export_deeplsd.py
.venv/bin/python experiments/reconstruct.py \
  --profile mobile --segmentation coreml12 --output results/native
```

These scripts execute Core ML on the Mac. They are not an installed iOS/Android application.

Geometry details are inspectable in [geometry.py](experiments/geometry.py) and [reconstruct.py](experiments/reconstruct.py). Segmentation outlines close outer rings; interior splits require line evidence. Endpoint snapping and intersection noding produce planar cells; an open graph falls back to an unresolved silhouette. Vanishing points are image-direction hypotheses, including points at infinity, not calibrated 3D. No Manhattan-world or forced five-face template is used. Face colors are image medians, not recovered surface normals or intrinsic reflectance.

The four targeted geometry tests cover segment agreement, a complete fan versus no-evidence abstention, a vanishing point at infinity, and all four screenshot crops. The experiment additionally verifies the 105 detector records, expected output dimensions, model hashes, and required artifacts. Evaluation annotations live under `research/evaluation/` and are only read by the evaluation script; inference and reconstruction do not read them.

**Acceptance status:** reproducible experiments, comparisons, native export checks, seven-image outputs and local prototype delivered. Fully automatic five-face reconstruction, reliable wall-fold selection, complete artifact rejection, and phone-device latency acceptance remain unmet.
