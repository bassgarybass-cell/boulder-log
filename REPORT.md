# Strategy B — executed geometry-first study

**Result: native deployment is feasible; the required automatic reconstruction quality is not yet achieved.** I ran four geometry checkpoints, SAM 2.1 Tiny, a zero-weight classical baseline, and two actual Core ML packages on all seven images. I inspected their images, including the grey support, pockets, teal forms, signs, watermark and rendered wall folds.

The best mobile foundation tested is **MoGe-2 Small → normal regions → small plane/curve fits**, with no SAM. I exported and executed a **71.65 MB FP16 Core ML model**. Its conversion is accurate, but the small model misses the grey support's five faces. The large reference extracts five regions there, yet its internal junction still differs from the annotation. **No tested fully automatic pipeline gets both that support and the wall folds reliably right within the mobile constraints.** A face count of five alone is not a pass.

The experiment and deliverables are complete. This is **not a production acceptance result or a measured phone benchmark**. Large models below are references only.

## Open the evidence

- [All seven inputs and recorded crops](results/inputs/contact-sheet.png), [input hashes/crop/UI exclusion manifest](results/inputs/manifest.json).
- [Grey support close-up](results/evaluation/grey-support-detail.png), [yellow pockets](results/evaluation/yellow-pockets-detail.png), [curved teal forms](results/evaluation/curved-teal-detail.png).
- [Small versus 4× token budget versus large](results/evaluation/small-highres-detail.png): more tokens did not recover the missing grey support in Small.
- [Research, papers, licences and upstream links](research/RESEARCH.md).
- [Measured timings and integrity checks](results/evaluation/artifact-checks.json).

Each pipeline produces `<image>-structure.png`, `<image>-structure-charcoal.png`, `<image>-faces.png`, and a contact sheet for **every** supplied image. `results/final/` is explicitly the **large quality reference**, not the mobile recommendation.

| Image | Side-by-side pipelines | Native MoGe output | Large reference |
| --- | --- | --- | --- |
| yellow-real | [Comparison](results/evaluation/yellow-real-pipeline-comparison.png) | [Contact sheet](results/mobile-moge/yellow-real-contact-sheet.png) | [Contact sheet](results/final/yellow-real-contact-sheet.png) |
| wall-banana | [Comparison](results/evaluation/wall-banana-pipeline-comparison.png) | [Contact sheet](results/mobile-moge/wall-banana-contact-sheet.png) | [Contact sheet](results/final/wall-banana-contact-sheet.png) |
| wall-red-blue | [Comparison](results/evaluation/wall-red-blue-pipeline-comparison.png) | [Contact sheet](results/mobile-moge/wall-red-blue-contact-sheet.png) | [Contact sheet](results/final/wall-red-blue-contact-sheet.png) |
| wc-render-1 | [Comparison](results/evaluation/wc-render-1-pipeline-comparison.png) | [Contact sheet](results/mobile-moge/wc-render-1-contact-sheet.png) | [Contact sheet](results/final/wc-render-1-contact-sheet.png) |
| wc-render-2 | [Comparison](results/evaluation/wc-render-2-pipeline-comparison.png) | [Contact sheet](results/mobile-moge/wc-render-2-contact-sheet.png) | [Contact sheet](results/final/wc-render-2-contact-sheet.png) |
| wc-render-3 | [Comparison](results/evaluation/wc-render-3-pipeline-comparison.png) | [Contact sheet](results/mobile-moge/wc-render-3-contact-sheet.png) | [Contact sheet](results/final/wc-render-3-contact-sheet.png) |
| wc-render-4 | [Comparison](results/evaluation/wc-render-4-pipeline-comparison.png) | [Contact sheet](results/mobile-moge/wc-render-4-contact-sheet.png) | [Contact sheet](results/final/wc-render-4-contact-sheet.png) |

## Results from visual inspection

“Partial” means useful geometry is present but a route card still needs correction. These are qualitative judgements, not an invented accuracy benchmark.

| Image / criterion | Native MoGe Small, 448² inference / 512-pixel geometry | Large MoGe + SAM/geometry proposals | Assessment |
| --- | --- | --- | --- |
| **Grey support: five annotated faces** | Does not recover the support as five faces; some silhouette leakage from nearby volumes | Finds **five** normal regions with the broad expected arrangement; projected edges meet at inconsistent locations near the holds | **Fail mobile; partial reference** |
| **Two yellow hexagonal pockets** | Finds prominent yellow shapes but merges proposals and loses recessed topology | Separates the volumes and finds several facets; inner rims, recesses and edge placement remain incomplete | **Partial, neither is an accurate pocket reconstruction** |
| **wall-banana: curved teal forms** | Merges neighbouring coloured forms and facets them incorrectly | Both prominent teal forms receive smooth quadratic fits and curved shading bands; smaller objects remain oversegmented | **Fail mobile; useful reference success for the two large teal forms** |
| **wall-banana: floor/text/watermark** | Misses the floor intersection in the compact pipeline; avoids text-shaped output | Recovers the main floor line; wall lettering and watermark are absent from final structure | **Partial** |
| **wall-red-blue** | Useful large red/blue outlines; incomplete facets and missing floor line | Better floor line and some black-volume structure; neighbouring red structures still merge | **Partial; warning sign rejected by geometry, roof details remain** |
| **wc-render-1** | Retains teal objects but misses most purple facets and wall folds | Recovers more purple geometry and the bottom boundary, but misses the upper wall fold network | **Fail for complete wall structure** |
| **wc-render-2** | Black object outlines are plausible; wall/floor geometry is absent | Black forms plus bottom lines; duplicate bottom line and missing panel structure | **Partial objects, failed wall geometry** |
| **wc-render-3** | Almost all shallow grey volumes disappear; only a bottom line survives | Merges separate grey structures into a large incorrect region and misses the fold network | **Strong failure for both** |
| **wc-render-4** | Finds many red forms but merges a ring with its neighbouring grey support; overfacets round forms | Better curved treatment of some red forms, but recessed ring structure and floor line remain incomplete | **Partial objects, failed full structure** |
| **Tape, counters and graphics** | Orange route tape is mostly rejected as geometry | Mostly rejected; initial run falsely detected the `2/4` screenshot counter | Counter now excluded by automatic UI detection; classical baseline still traces tape/sign/paint boundaries |

The counter fix is an explicit **UI exclusion**, not evidence of learned semantic robustness. Its rounded ends are detected in the screenshot corner; the exclusions are recorded. In-photo gym signs and watermark are not manually masked. The photo overlay preserves original photo content; the charcoal/face outputs omit excluded UI geometry.

## Rank by quality × simplicity / native feasibility

This is a decision aid using deliberately coarse **subjective** grades, not a scientific metric. Quality Q: 1 = mostly boundaries/incomplete geometry, 2 = useful volume geometry with critical misses, 3 = better critical regions but still significant errors; 4–5 would require substantially better coverage. Feasibility S: 5 = classical or published small native package, 4 = our verified single-model native export, 2 = additional conversion work, 0 = excluded by the product constraint. Scores do not override the mandatory grey-support/wall-fold failures.

| Rank | Option | Q × S | Why |
| --- | --- | --- | --- |
| 1 | **MoGe-2 Small Core ML + classical geometry; no SAM** | 2 × 4 = **8** | Actual 71.65 MB package; direct normals are smoother and less texture-sensitive. Best foundation, **not a passing solution**. |
| 2= | DA2 Small Core ML + classical geometry | 1 × 5 = **5** | Easiest published native deployment and very fast inference; depth differentiation introduces texture noise and wrong facet structure. |
| 2= | Bilateral filter + LSD + chromatic components | 1 × 5 = **5** | Zero learned weights, simple and fast; cannot reliably distinguish cast shadow, paint and true folds. No five-face recovery. |
| 4 | DA3 Small + classical geometry | 1 × 2 = **2** | Actual depth/camera predictions executed, but no quality advantage here sufficient to justify another conversion path. |
| Reference only | MoGe-2 Large + SAM Tiny + geometry | 3 × 0 = **0** | Best grey/teal evidence, but large weights and proposal overhead disqualify it as the product pipeline. |
| Unranked | MoGe-3, DSINE, Metric3D v2, Marigold, StableNormal, Hyden | Not executed | Researched, with licence/platform/size exclusions documented. No fabricated quality score. |

**The simplest pipeline demonstrated to get the grey support and wall folds right automatically: none.** If correctness is mandatory for a product today, an editable line/polygon graph with explicit user correction is the honest fallback. A model can supply suggestions. That fallback changes the interaction contract; it is not an automatic success claimed by this experiment.

For further automatic work, the strongest evidence supports a small **domain-trained normal/face-boundary model**, rather than adding diffusion or SAM to the mobile stack. This is a proposed next experiment, not a trained model delivered here.

## Native feasibility, size and latency

Sizes are decimal MB of files, **not peak memory**. The strategy's final native-app update supersedes its earlier browser-only and ~25 MB limits.

| Option | Licence | Size / native format | On-device latency evidence / expectation |
| --- | --- | --- | --- |
| Classical baseline | OpenCV Apache-2.0; NumPy/SciPy BSD families | **0 MB weights**; ordinary C++/Swift/Kotlin image processing | No phone measurement. Desktop Python 0.13–0.60 s. A native port is feasible, but a phone time is not established. |
| DA2 Small | Apache-2.0 Small weights/code | **49.819 MB actual Apple FP16 Core ML**; PyTorch 99.218 MB. Qualcomm publishes ONNX/QNN/TFLite. | Apple reports **31.10–33.90 ms** on two iPhones; Qualcomm lists **30.652–67.65 ms** for TFLite on Snapdragon 8 Gen 3/8 Gen 1. Inference only, vendor measurements. |
| **MoGe-2 Small** | MIT, with Apache-2.0 DINOv2 components | **71.645 MB actual exported Core ML**, iOS 17 target, 448² static input. Original FP32 checkpoint 140.550 MB. | Our Mac warm forward: **23.2–24.6 ms**. No iPhone measurement. A separate conversion author reports ~522 ms on Pixel 8a GPU with a **136 MB FP32 LiteRT** graph. Subsecond phone inference is plausible; **<1–2 s full pipeline is unverified**. |
| DA3 Small | Apache-2.0 selected checkpoint | **137.249 MB FP32**, 34.299M actually loaded parameters; ~68.6 MB is only an FP16 weight estimate. No Core ML/TFLite conversion validated here. | No defensible phone timing yet; measured Mac MPS median 0.246 s. |
| SAM 2.1 Tiny | Apache-2.0 | **156.008 MB** checkpoint; FP16 weight arithmetic ~78 MB. Published Apple SAM2 Tiny conversion exists, but is not this executed 2.1 package. | One prompted image is different from automatic proposals. Our automatic passes take 5.3–15.9 s on Mac. Excluded from the minimal pipeline. |
| MoGe-2 Large / MoGe-3 L | MIT + backbone terms | **1323.8 / 1481.3 MB** checkpoints | Reference only. MoGe-3 current implementation requires a non-Mac Triton/FlexGEMM stack. No phone target or fabricated phone latency. |
| DSINE | Original licence restricts commercial use, including commercial development research | Not downloaded/exported; size not audited because licence already excludes this use | Not a product candidate; no phone estimate. |
| Metric3D v2 | BSD-2-Clause code; checkpoint commercial rights need confirmation | Multiple S/L/G checkpoints; upstream ONNX available. No mobile package/size audited here. | Research only; no validated Core ML/TFLite or phone timing in this study. |
| Marigold / StableNormal | OpenRAIL++ / Apache-2.0 metadata respectively | FP16 diffusion components about **2580 MB / 4060 MB**, before some additional assets | Reference-only class. Neither executed; no latency/quality claim. |

Primary evidence: [Apple DA2 package](https://huggingface.co/apple/coreml-depth-anything-v2-small), [Qualcomm exports](https://huggingface.co/qualcomm/Depth-Anything-V2), [MoGe LiteRT conversion author's measurements](https://huggingface.co/mlboydaisuke/MoGe-2-LiteRT), [Apple SAM2](https://huggingface.co/apple/coreml-sam2-tiny). Remaining licences and papers are linked individually in [research notes](research/RESEARCH.md).

**Actual MoGe Core ML conversion:** fixed positional embeddings and UV grids were baked for the static resolution; a documented coremltools/NumPy scalar-cast compatibility fix was applied in-process. The FP32 rewrite had maximum error **0.0** on the export check. Across all seven real inputs, Core ML versus equivalent PyTorch forward normal error averaged **0.020–0.102°**, with per-image 95th percentiles **0.069–0.412°**. These are conversion errors, **not errors against ground-truth normals**. All outputs were finite. [Export record](research/moge-coreml-export.json), [per-image validation](results/predictions/moge-coreml/timings.json).

The [Core ML package](.cache/models/coreml/MoGeSmallForwardFP16.mlpackage) is present locally at `.cache/models/coreml/MoGeSmallForwardFP16.mlpackage`. It exports points, normals, mask and scale. Focal/shift recovery, reprojection and structure fitting remain explicit operations. A Python prototype plus an executable Core ML graph is **not a finished iOS/Android app**. The geometry/UI code still requires a native port and actual-device performance validation.

For the earlier browser scenario, Core ML is unavailable to browser JavaScript. Official MoGe ONNX exports are forward-only, and require the same calibration work; Transformers.js does not automatically support this complete pipeline. No browser or Android execution was claimed.

## Measured local performance

Machine: **Apple M5 Pro, 48 GiB, macOS 26.6.1, Python 3.11.17**, PyTorch 2.8.0/MPS, coremltools 9.0. Exact environment and source/checkpoint revisions are committed in `research/`.

| Executed inference | Median across 7 images | Range |
| --- | ---: | ---: |
| MoGe Small, 2500 tokens, MPS | 0.236 s | 0.204–2.403 s |
| MoGe Large, 2500 tokens, MPS | 0.924 s | 0.737–1.424 s |
| DA2 Small, MPS | 0.136 s | 0.116–0.385 s |
| DA3 Small, MPS | 0.246 s | 0.181–1.179 s |
| Apple DA2 FP16 Core ML, warm | 0.0112 s | 0.0106–0.0123 s |
| Our MoGe Small FP16 Core ML, warm | 0.0242 s | 0.0232–0.0246 s |
| SAM automatic grid 32 | 6.213 s | 5.265–8.774 s |
| SAM higher-recall grid 48 | 13.166 s | 11.348–15.905 s |

PyTorch rows are one synchronized run per image, include early shader/cache effects, and exclude model loading and PNG creation. Core ML rows use the median of three warm predictions after a first prediction. First prediction was **6.218 s for Apple DA2** and **3.957 s for exported MoGe**, in addition to model-load time. Compute units were `ALL`; actual ANE/GPU dispatch was not profiled.

For the compact native-MoGe experiment, 512-pixel proposal/fitting stages bring the **sum of measured stages to median 1.78 s, range 0.77–2.36 s on this Mac**. This includes Python processing and some file/PNG I/O; it is not an instrumented phone transaction. The 1024-pixel geometry variants take substantially longer despite fast neural inference. It would be misleading to advertise “24 ms reconstruction.”

The server alternative is not recommended under the final constraint. For comparison only, current Modal L4 + 2 CPU cores + 8 GiB rates imply **$0.00026596 per billed second**, or $0.00266 for 10 seconds. Those are conditional arithmetic examples, not measured server latency; load and idle billing matter. No server was provisioned. [Pricing](https://modal.com/pricing).

## Methods actually implemented

1. **Input preparation.** Preserve source files. Automatically locate the bright embedded photo panel in the four screenshots, crop the dark app UI, resize the longest edge to 1024, and detect the rounded counter overlay for geometry exclusion. No perspective rectification or annotation tracing.
2. **Geometry inference.** MoGe gives direct normals, points and estimated camera geometry. DA3 gives depth/camera predictions. DA2 produces relative disparity; the depth-to-normal baseline uses an explicitly uncalibrated inverse-depth transform and assumed camera. DA2 normal pictures must not be read as metric measurements.
3. **Proposals.** For the small pipeline, use dominant connected normal regions, local normal deviation, chromatic connected components and narrow-neck splitting. Appearance supplies possible boundaries; geometry accepts them. The reference additionally runs SAM at two recall levels. Masks do not themselves prove a face or volume.
4. **Planes.** Adaptive normal clustering and connected components, then RANSAC/trimmed total-least-squares point-plane fitting. Keep direct-normal fits when depth smoothing disagrees. Reject candidates without sufficient relief/normal support.
5. **Fold lines.** Intersect fitted 3-D planes and project the intersection with the estimated intrinsics. A joint offset fit uses region-boundary rays to reduce depth/normal inconsistency. Clip lines to observed adjacency; point contact is insufficient. These are not Canny edges relabelled as 3-D folds.
6. **Curves and rendering.** Fit local quadratic surfaces and require a substantial residual improvement plus agreement with predicted normals. Render accepted curves in smooth shading bands; render planes with fixed synthetic lighting. Conservative curve selection avoids turning every faceted pocket into a bowl, but still misses genuine curves.

The pure classical baseline separately runs bilateral denoising, OpenCV LSD and hue components. Its `faces.png` is labelled **appearance regions**, not reconstructed 3-D faces.

No algorithm fixes the grey support to five faces. The normal clustering tolerance was adjusted from 9° to 7° after examining the supplied examples; this is **development-set tuning**, not held-out validation. Pixel crop rectangles in `evaluate.py` are for visual review only. Inference and reconstruction never read the annotation.

## The shadow-invariance premise was tested

Physical surface normals are lighting-invariant. **RGB-estimated normals are not guaranteed to be.** I applied the same deterministic 45% darkening stripe to three unchanged scenes and reran both MoGe sizes.

| Image | Small mean / p90 change | Large mean / p90 change |
| --- | ---: | ---: |
| yellow-real | 3.85° / 8.41° | 4.74° / 9.94° |
| wall-banana | 5.05° / 11.45° | 1.81° / 3.65° |
| wc-render-3 | 3.70° / 11.43° | 1.70° / 3.39° |

The large model generally suppresses the existing wall shadow better than classical edges, but it is not invariant and is not uniformly better under the perturbation. These numbers measure **consistency**, not physical normal accuracy. [Metrics](results/evaluation/shadow-metrics.json), [yellow evidence](results/evaluation/yellow-real-moge-large-shadow.png), [banana evidence](results/evaluation/wall-banana-moge-large-shadow.png), [render evidence](results/evaluation/wc-render-3-moge-large-shadow.png).

## Reproduce

The existing `.venv` is ready. All commands below run from this worktree. Do not use the inherited `node_modules` symlink; the production React app was not changed.

```bash
# Zero-model baseline; no checkpoint download
.venv/bin/python scripts/run_experiment.py --mode classical

# Reproduce the actual compact native candidate, including export and validation
.venv/bin/python scripts/run_experiment.py --mode native-moge

# Published Apple depth-model alternative
.venv/bin/python scripts/run_experiment.py --mode native

# Full matrix, reusing the already generated raw tensors
.venv/bin/python scripts/run_experiment.py --mode all --skip-inference

# Numerical invariants and artifact integrity
.venv/bin/python scripts/test_geometry.py
.venv/bin/python scripts/summarize.py
```

For a fresh checkout with Python 3.11:

```bash
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements-experiment.txt
.venv/bin/python scripts/bootstrap.py --mode all
.venv/bin/python scripts/run_experiment.py --mode all
```

Core ML commands require macOS. Small/reference PyTorch inference also supports CPU; CUDA can be selected with `scripts/infer.py --device cuda`. The bootstrap checks exact source revisions and checkpoint SHA-256 values. Heavy weights, vendor source checkouts, environments and raw NPZ tensors are retained locally but ignored by Git; reproducing on another machine downloads them.

Validation: **four numerical tests pass**, covering RANSAC outliers, known projected intersection, quadratic-versus-flat fitting, and boundary-ray offset correction. **126 required PNGs** across six pipelines have valid files and dimensions matching the prepared inputs; all geometry JSON numbers are finite. Contact sheets and detailed geometry diagnostics are included. Dataset quality was assessed by visual inspection, with only the supplied grey annotation as topology evidence; no ground-truth depth/normals, independent held-out set, phone hardware test, deployment, or production integration was available or claimed.
