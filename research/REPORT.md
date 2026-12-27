# Wall structure and volume facets: tested research

Research date: 20–21 October 2026. Target: commercial **native iOS/Android**, with browser compatibility useful during transition. The updated budget is roughly 50–100 MB and under 1–2 seconds on a recent phone. Large geometry and diffusion models are **quality references only**, including MoGe; none is the recommended shipping pipeline.

## Decision

**No tested compact automatic method reliably recovers both the grey support's five faces and the wall folds.** Swapping LSD for a learned line detector does not fix shadows. Adding relative depth helps suppress some painted edges and recognize curved volumes, but its derived normals introduce incorrect partitions.

The simplest defensible product pipeline is **classical line proposals → an editable structure graph → holds placed on the approved structure**. Keep the existing SlimSAM available for object silhouettes. Allow the user to correct an uncertain crease or mark a surface curved; do not automatically commit a guessed topology. The included deterministic graph renderer reproduces the user's five-face correction with no neural weights. That result is explicitly assisted.

If automatic assistance is valuable enough to justify another model, add **Depth Anything V2 Small**, preferably Apple's 49.8 MB Core ML model on iOS, with a supported Android export. Treat its depth as a proposal/filter, not a five-face solution. Do not ship the Python normal-clustering prototype unchanged or promise fully automatic recovery on these fixtures.

The strongest grey-support references were **MoGe-2 Large and Marigold Normals v1.1 on the enlarged crop**, each producing five proposed faces after general normal-region cleanup. Their matched face IoU was about 0.85 against the approximate annotation. The same success did **not** hold on the downscaled full photograph. Marigold also flattened much of the synthetic screenshot geometry. These are useful references, not universal upper bounds.

Start visually with [the detailed comparison](sheet-yellow-detail.png), [MoGe Large's five faces](proto/yellow-detail-large-faces.png), [Marigold's five faces](proto/yellow-detail-marigold-faces.png), and [the explicitly assisted result](proto/yellow-detail-assisted-faces.png). The default [compact proposal](proto/yellow-detail-faces.png) is deliberately retained, including its failure.

## What actually ran

Sixteen base methods ran on **all seven fixtures plus one disclosed detail crop**: DA2 Small, MoGe-2 Small/Large, Metric3D v2 Small, Marigold Normals, LSD, EdgeDrawing, ELSED, DeepLSD, SOLD², log-chromaticity LSD, SLIC, SlimSAM, SAM2.1 Tiny, EfficientSAM ViT-T and MobileSAM. Additional runs covered relative-depth-derived normals, plane clustering/RANSAC, common-junction fan fitting, vanishing-point estimation, seven synthetic-shadow perturbations and real Chrome inference.

The machine was an Apple M5 Pro with 48 GB unified memory, macOS 26.6.1, Python 3.12.15 and PyTorch 2.14.1/MPS. Checkpoints and source revisions are recorded under [sources/](sources/). [SURVEY.md](SURVEY.md) gives primary GitHub/paper/model-card links, the full candidate screen and reasons for not running other candidates.

Important protocol details:

- Every method saw the same EXIF-corrected image, at a maximum side of 768 pixels. The WC screenshots had browser/UI margins removed by the same bright-row-band rule. The count badge inside the render remained and sometimes generated false geometry.
- `yellow-real` became 353×768. `yellow-detail` is a 768×576 crop from the original full-resolution photograph, covering the grey support and two yellow volumes. It is **an additional resolution experiment**, not a replacement for the full-frame result.
- All four SAMs received identical human coarse boxes in [prompts.json](prompts.json). Their masks are assisted object proposals, not automatic volume detection or facet segmentation. The `-auto` variant omits these boxes and has no instance face extraction.
- MoGe used 1800 tokens, float32. Metric3D used its official 616×1064 input preparation with two CUDA-allocation defaults made device-portable. Its depth remains canonical because focal calibration is unavailable.
- Marigold used four denoising steps, one ensemble member, fp16, resolution 768 and seed 42. This is a bounded practical configuration, not an exhaustive diffusion-quality search.
- Automatic inference never reads the red annotation. Evaluation and the explicitly assisted renderer read it separately. Parameters were developed on these fixtures; there is no held-out validation set.
- Normal images use each model's own axis/sign convention. Compare boundaries and within-surface constancy, not matching RGB hues between models.

## Measured comparison

Times below are **observed Mac samples**, subsequent-image median, excluding model download/load and first-image warmup. They are not phone predictions or controlled benchmark confidence intervals. Shapes vary; some jobs overlapped other research jobs. The original classical timings include some array serialization; ELSED's timer measures detection alone, so these numbers are not a controlled detector speed ranking. SAM timing includes mask postprocessing but the Transformers preprocessing happens before its timer. See [timings.json](timings.json) and [runs.jsonl](runs.jsonl).

Sizes are decimal MB of the stated files, not peak RAM. Quality descriptions refer to inspected outputs, not published leaderboard scores.

| Method | Grey support / yellow hexagons | Curved teal volumes | Wall folds and floor | Weights / licence | Mac median |
|---|---|---|---|---|---:|
| EdgeDrawing | Best classical grey-ray coverage, but follows shadow; crisp hex edges without face semantics | Fragmented contours | Useful line proposals; also paint, roof and floor seams | 0 MB; OpenCV Apache-2.0 | 6 ms |
| LSD | Misses weak grey rays and follows shadow; detailed yellow edges | Short tangent fragments | Many accurate edges plus clutter | 0 MB; OpenCV Apache-2.0 | 18 ms |
| ELSED | Grey-ray coverage similar to LSD; follows about 90% of shadow; crisp yellow edges | Tangent/contour fragments | Fast useful proposals; still traces paint and floor seams | 0 MB; Apache-2.0 | 1.5 ms, detection only |
| DeepLSD | Shadow remains; no improvement over EdgeDrawing on the annotated grey case | Cleaner but incomplete contours | Useful long segments, still cannot label folds | 102.90 MB; MIT | 156 ms |
| SOLD² | Sparse grey/hex details; shadow remains | Omits much curvature | Cleaner sparse proposals; misses useful segments | 146.46 MB; MIT | 750 ms |
| DA2 Small | Depth shows protrusion; derived normals yield **8 wrong grey regions**, inaccurate inset facets | Smooth bulges; compact prototype preserves the two teal surfaces as curved | Strong floor-depth change; weak subtle folds and border artifacts | 99.17 MB fp32 / 49.64 fp16 ONNX / 27.26 q8; Apache-2.0 | 43 ms |
| MoGe-2 Small, reference | Grey's two upper faces nearly indistinguishable; final clustering collapses grey to one uncertain region; broad hex facets visible | Good continuous normal changes | Good real-photo floor separation; weak WC folds | 140.55 MB; MIT plus component notices | 173 ms |
| MoGe-2 Large, reference | **5 grey faces on crop**, 4 at full-frame resolution; strong exterior facets, imperfect yellow center/inset partition | Good; prototype keeps teal curved | Best overall geometric reference here, particularly WC3; missing/background geometry remains | 1323.82 MB; MIT plus component notices | 369 ms |
| Metric3D Small, reference | Grey upper faces collapse; 2 proposed crop faces; yellow normals too smooth | Good smooth normals; this also makes the heuristic misclassify yellow hexagons as curved | Real-photo floor good; WC3 almost flat | 150.12 MB; BSD code, checkpoint commercial clearance unresolved | 174 ms |
| Marigold Normals, reference | **5 grey crop faces**, sharp same-material folds and inset normals; final small yellow bevel regions still merge | Normals are curved, but the shared heuristic wrongly facets the teal objects | Good real-photo floor; weak/flattened WC renders | 2580.08 MB fp16 components; OpenRAIL++ weights, Apache code | 952 ms |
| SLIC | Regions follow lighting/texture, not planes | Over-partitions | Over-partitions paint, bolts and floor | 0 MB; BSD implementation | 212 ms |
| Log-chromaticity LSD | Suppresses grey shadow **and true grey creases**; keeps colour boundaries | Colour contours only | Retains paint stripe edges; cannot infer folds | 0 MB; OpenCV/NumPy | 21 ms |
| SlimSAM 77 | Useful outer object masks; no internal face semantics | Useful silhouettes | Not a wall-fold detector | 38.93 MB original / 13.79 MB existing q8 pair; Apache-2.0 | 388 ms |
| EfficientSAM ViT-T | Similar useful silhouettes; cleaner selected black volume than SlimSAM | Useful silhouettes | Not a wall-fold detector | 40.98 MB; Apache-2.0 | 88 ms |
| MobileSAM | Similar silhouettes; some mask extent differences | Useful silhouettes | Not a wall-fold detector | 40.73 MB; Apache-2.0 | 76 ms |
| SAM2.1 Tiny, reference | Good silhouettes, no five-face segmentation | Useful silhouettes | Not a wall-fold detector | 155.91 MB; Apache-2.0 | 94 ms |

Earlier first-image runs observed DA2 at about 0.96 s, SAM2 at 1.43 s, SOLD² at 2.49 s and Marigold at 5.99 s; a later cached rerun may be faster. Downloads were sometimes extremely slow; those minutes are not inference latency. Original float SlimSAM was tested here; the table does not imply its timings or masks equal the application's q8 implementation.

### Grey-support measurements

[evaluation-reference.png](evaluation-reference.png) shows the approximate transcription: red true rays, blue cast-shadow edge, occluding holds ignored. Boundary tolerance is 6 pixels at 768×576. This is one manually transcribed case, without physical 3-D normals or exact camera calibration.

| Output on detail crop | Proposed grey faces | Line-candidate recall / precision | False-shadow line coverage | Face-partition boundary F1 | Matched face IoU, penalizing extra/missing faces |
|---|---:|---:|---:|---:|---:|
| LSD | — | .610 / .537 | .993 | — | — |
| EdgeDrawing | — | .805 / .642 | .908 | — | — |
| ELSED | — | .613 / .562 | .902 | — | — |
| DeepLSD | — | .547 / .499 | .987 | — | — |
| SOLD² | — | .370 / .549 | .948 | — | — |
| Compact DA2 + SlimSAM prototype | 8 | .552 / .677 | .046 | .442 | .348 |
| MoGe Small + SAM2 reference | 1, uncertain | .457 / 1.000 | .000 | .048 | .063 |
| Metric3D + SAM2 reference | 2 | .309 / .891 | .000 | .137 | .173 |
| MoGe Large + SAM2 reference | 5 | .702 / .788 | .059 | .791 | .854 |
| Marigold + SAM2 reference | 5 | .610 / .919 | .144 | .788 | .857 |

**Candidate-line precision is not face accuracy.** The compact method rejects most of the detected shadow line but its generated region boundaries still cover about 44% of that shadow locus. MoGe Small's perfect surviving-line precision comes with very low coverage and no valid five-face partition. A correct count alone is also insufficient; the region IoU and visual comparison matter.

The weak upper-face separation explains the small-model failure: median normals of those two annotated faces differ by only **0.41° with MoGe Small and 0.52° with Metric3D**, versus 36.83° for MoGe Large and 22.04° for Marigold. These are differences between predictions, not errors against measured normal angles.

### Per-image visual review

I opened and inspected every contact sheet, the grey reference annotation, full input images and enlarged face outputs.

| Image | Observed result and failure |
|---|---|
| [yellow-real](sheet-yellow-real.png) | At 353×768, grey and yellow facets are too small. Large MoGe retains more structure but only four grey regions; Marigold and Metric3D largely flatten these volumes. Classical detectors strongly trace the sunlight edge. Compact curved/planar decisions are wrong on the tiny yellow objects. Use an original-resolution ROI before judging fine geometry. |
| [yellow-detail](sheet-yellow-detail.png) | Large MoGe and Marigold distinguish the five grey faces without adopting the cast-shadow split. Marigold's raw normals describe the inset yellow geometry best; the shared region cleanup still loses small bevels. DA2 and small normals do not solve the grey topology. |
| [wall-banana](sheet-wall-banana.png) | All geometry references separate floor from wall and show smooth teal normals. Compact/MoGe prototypes keep the two selected teal volumes curved. Marigold's normals are good but our curve classifier fails on them and draws facets. White/black painted bands dominate raw line and chroma methods. |
| [wall-red-blue](sheet-wall-red-blue.png) | Depth identifies the floor and large protrusions. Larger normal references preserve more of the red/black volume creases. Raw lines also trace text, roof and floor-mat seams. The compact output remains a proposal with excess roof edges and incomplete true wall/floor line coverage. |
| [wc-render-1](sheet-wc-render-1.png) | MoGe Large retains the upper folded-wall shape and volumes better than Small/Metric3D. Marigold strongly flattens this render. Line detectors capture silhouette and orange stripe; neither establishes whether a stripe edge is a fold. Compact output has duplicated silhouette/background lines. |
| [wc-render-2](sheet-wc-render-2.png) | All line methods find the orange band and outer wall. Geometry models preserve some black-object curvature but weakly resolve the shallow right wall fold. The compact filter removes much stripe clutter yet loses useful fold evidence too. |
| [wc-render-3](sheet-wc-render-3.png) | Strongest render stress test. MoGe Large retains the central diagonal fold/volume arrangement best. Metric3D nearly erases it; Marigold is weak; DA2 gives some useful local crease cues. Our smoothness heuristic wrongly marks the selected angular lower object curved for DA2/MoGe Large. |
| [wc-render-4](sheet-wc-render-4.png) | DA2/MoGe/Metric3D recognize the red domes' smooth shape; raw line methods mostly see silhouettes and paint. Large MoGe retains more of the left wall wedge. Compact structure misses weak folds and has background-border proposals. Marigold underestimates detail. |

SAM2 did not supply internal facet boundaries. EfficientSAM/MobileSAM were credible lighter silhouette alternatives, but these few boxes do not justify a global segmentation ranking. On the grey crop, some SAM masks exclude mounted holds, leaving holes; those are occlusions, not missing support faces.

A further zero-weight geometry ablation, [common-junction fan fitting](scripts/fan_hypothesis.py), tested whether straight crease concurrence could recover the grey support without normals. It inferred a silhouette and searched line intersections without reading the annotation or requesting five faces. It **abstained on the grey crop**: the SlimSAM silhouette includes a shadow protrusion, giving six corners, with only three sufficiently supported rays. It also proposed a questionable five-way split on the red volume in `wall-red-blue`. This is another reason to keep an editable graph rather than treating a shape prior as a reliable automatic answer. The ablation ran on all eight inputs and is saved as `-fan`.

## Ranking by useful quality × simplicity / phone feasibility

This is an engineering ordering, not a numerical benchmark with arbitrary multiplied scores.

| Rank | Option | Why / native feasibility / expected latency |
|---:|---|---|
| 1 | **EdgeDrawing or LSD + editable planar graph**, existing masks optional; ELSED is another native option | Zero additional model weights, though native library binaries still have a footprint. C++/Swift/Kotlin line detection and 2-D polygonization are straightforward; WASM is also plausible. The included assisted renderer gets the grey topology right from the user's correction. Mac proposals/detection take about 1.5–18 ms under the differing timers above; assisted rendering takes about 42–70 ms including image I/O. Sub-second phone computation is a reasonable engineering target, **not measured**; interaction time is separate. Automatic fold selection remains unsolved. |
| 2 | **DA2 Small + existing SlimSAM + the same editable graph** | Optional assistance, about 63.6 MB using Apple's fp16 DA2 plus the existing q8 SlimSAM pair, excluding runtime/binaries. DA2 has actual Core ML and Android export evidence. Its phone inference should fit the 1–2 s budget based on vendor measurements below, but full app latency/memory and SlimSAM acceleration are unmeasured. It still needs grey-face corrections. |
| 3 | EfficientSAM or MobileSAM silhouette replacement | About 41 MB each, or about 91 MB combined with fp16 DA2. EfficientSAM supplies full and split ONNX exports. MobileSAM has an ONNX export script, but decoder export alone is not proof of a fully accelerated encoder. Native ORT is a plausible path; Core ML/TFLite parity and phone latency were **not measured**. No decisive fixture benefit warrants replacing an already integrated SlimSAM yet. |
| 4 | Learned lines as an extra component | DeepLSD adds 103 MB, runtime/postprocessing complexity, and retains the critical shadow. SOLD² is larger and slower here. No measured mobile advantage. Retain as references; do not add to the shipping stack. |
| Excluded | MoGe Small/Large, Metric3D, Marigold, StableNormal, SAM2 | Quality references per the hard constraint. Exportability or hypothetical fp16/quantization does not make them the recommendation. No phone latency claim. |

For **fully automatic, correct grey faces plus correct wall folds**, the answer is **no demonstrated compact solution in this research**. The simplest demonstrated *corrected* result is the editable graph. Wall folds likewise need review of candidate lines; there is no labelled all-wall-fold benchmark here and no claim that the corrected grey example proves automatic wall accuracy.

### Native and browser evidence

Apple provides a 49.8 MB fp16 **DA2 Small Core ML package**, with published Neural Engine measurements of 31.10 ms on iPhone 12 Pro Max and 33.90 ms on iPhone 15 Pro Max at its 518×396 model input. These are Apple's measurements, not measurements from this session, and not the complete route-card pipeline. [Apple model card](https://huggingface.co/apple/coreml-depth-anything-v2-small).

Qualcomm provides pre-exported ONNX/QNN/TFLite DA2 Small at 518×518. Its current table reports, for example, 34.164 ms float ONNX or 30.652 ms float TFLite on Snapdragon 8 Gen 3 NPU; peak memory can approach 0.5 GB despite small weights. Device-specific runtime/delegate integration matters. [Qualcomm model card](https://huggingface.co/qualcomm/Depth-Anything-V2). Native ORT supports mobile deployment, but does not guarantee every exported node uses the accelerator. [ORT mobile documentation](https://onnxruntime.ai/docs/tutorials/mobile/).

Actual local Chrome 155 results, Apple Metal adapter, isolated localhost:

| Export actually executed | File | Observed desktop inference | Evidence / limitation |
|---|---:|---:|---|
| DA2 q8, WASM, 4 threads | 27.26 MB | 421–1251 ms across 8 images | [results](browser-results.json), [outputs](browser-depth-review.png); shapes differ |
| DA2 fp16, WebGPU | 49.64 MB | 58–199 ms across 8 images | Same harness; first use of a shape can compile kernels |
| MoGe Small fp32, WebGPU, reference only | ~140 MB | 169–195 ms warm; first 1311 ms | 512×384, 1200 tokens, neural forward only |
| Same MoGe export, WASM 4 threads | ~140 MB | 2711–2846 ms | Much slower; not a recommended fallback model |

MoGe WebGPU normals agreed with the matching PyTorch forward pass: mean absolute component difference **2.65×10⁻⁷**, maximum **6.42×10⁻⁶**. This verifies the export's numerical behavior on one image, not its geometric truth. Focal/shift recovery was excluded as required by the official export design. [Browser results](moge-browser-results.json), [export details](moge-export.json), [official notes](https://github.com/microsoft/MoGe/blob/main/docs/onnx.md).

No physical iPhone/Android inference, Core ML conversion test, thermal test, peak-memory measurement or production mobile integration was performed. Browser tests used system Chrome with WebGPU enabled explicitly. They establish a desktop runtime path only.

## Working prototype and its boundaries

[scripts/prototype.py](scripts/prototype.py) implements the compact automatic proposal path:

1. Predict DA2 relative inverse depth on the original photo/crop. Convert to a provisional point map using a positive inverse-depth offset and an assumed 60° field of view; derive normals. These are uncalibrated geometry cues. Do not clip the depth range at display percentiles: that manufactured a false floor crease during development.
2. Use optional disclosed object masks. Generate EdgeDrawing image segments and additional segments from normal channels. Compare normals on both sides at two distances; reject unsupported/gradual changes and duplicates.
3. Cluster normals, split connected regions and merge adjacent orientations within 12°. Reject tiny face regions below 5% of the object. Check RANSAC consistency when a point map exists. A multiclass affine partition can straighten boundaries only if it agrees with at least 78% of the normal labels. No fixed pyramid, hexagon or five-face prior is used.
4. Retain continuous shading for surfaces classified curved. Suppress short lines outside selected volumes, then emit original-perspective lines, face proposals and JSON metadata.

The scale and curvature rules are heuristic. They suppress real narrow bevels, can confuse smoothed planes with curves, and fail across model domains. RANSAC can validate a wrong predicted surface against itself. Clean-looking polygons are not evidence of correct reconstruction.

The required default outputs exist for all seven fixtures: `proto/<image>-structure.png` and `proto/<image>-faces.png`. Cyan lines are geometry-gated proposals, gold contours are prompted silhouettes, orange boundaries are inferred regions. Muted backgrounds in `-faces.png` are diagnostic normal regions, not a finished route-card design.

The `-large`, `-marigold`, `-metric`, and `-reference-small` variants run the same region logic on reference geometry with SAM2 masks. Their comparison includes a different silhouette model from the compact path; inspect mask panels rather than treating it as a controlled one-variable ablation.

[scripts/review_graph.py](scripts/review_graph.py) is the recommended simple correction primitive: accept outline/crease edits, form a planar graph, polygonize it, and fill each face with robust observed colour. [reviewed-grey.json](reviewed-grey.json) explicitly transcribes the supplied user annotation. It produces exactly five faces on both the crop and the full-frame mapping. **This is a user-assisted rendering demonstration, not a model success or an evaluation score.**

Four synthetic checks pass: photometric edge rejection when normals agree, true normal-step acceptance, smooth-dome handling, RANSAC outlier resistance, with graph area/topology tested in the same suite (four test cases; the first includes both edge checks). The seven synthetic multiplicative-shadow runs changed MoGe Small's median normals by 0.63–1.44°; that supports stability to this perturbation, **not general shadow invariance**. Learned normals still depend on lighting cues and can flatten real folds.

## App implementation plan

The current flow in `src/lib/geo/compute.ts` calls `volumeGeometry` for supports/volumes, and `src/lib/geo/volumes.ts` selects partitions from photometric variance. `src/lib/geo/client.ts` supplies rectified pixels. Replace the ownership/order of this work before adding more shape fitting:

1. Add a persisted `StructureGraph` keyed by original-photo hash, preprocessing transform, method revision and edits. Represent `wall-plane`, `volume-plane`, `curved`, and `uncertain` surfaces; represent `crease`, `silhouette`, `floor`, and `unconfirmed` edges. Store source evidence and confidence, never a face count as ground truth.
2. Run classical proposals on the **original unrectified image**. Let the user retain/delete/snap a few lines, join a missing crease, and mark a curved surface. Reuse existing colour/SlimSAM masks when available, without making structure depend on the chosen route colour. Cache accepted structure across all routes in the same photo.
3. Add DA2 only behind an optional assistance path after measuring reduced correction effort. Global depth can suggest floor/wall boundaries; use an original-resolution object ROI for small volumes. Map 2-D proposals back to the source photo; do not merge camera-frame normals from independently cropped views without accounting for the transform.
4. Place route holds **after** the structure pass using the existing colour detection/SAM flow. Attach each hold to a surface or leave the attachment unknown. Treat mounted holds as occluders when cleaning final face boundaries; do not let chalk or a mounted hold create a new support plane.
5. Render approved planar faces and smooth curved silhouettes, then holds. Keep uncertain surfaces simple. Apply any desired display rectification to the final 2-D graph; a single homography cannot physically rectify several non-coplanar wall panels.
6. Use a native worker/background queue, cached model and cancellable inference. For iOS start from the published Core ML DA2 package; for Android validate the chosen TFLite/QNN/ORT delegate on actual supported devices. The research Python/sklearn pipeline is not a drop-in mobile runtime.

Before enabling automatic acceptance, collect independent climbing annotations: at least grey-like shadow cases, inset hexagons, domes and folded walls, with an explicit “unknown” category. Measure crease precision/recall, extra-face rate, correction time and curved-surface errors. Test full photo and ROI separately. Verify cold and warm latency, peak RAM and thermal behavior on a mid-range Android and an older supported iPhone. A five-face count on this one tuned crop is not a release criterion.

## Screened candidates, cost and completion evidence

[SURVEY.md](SURVEY.md) covers every named family plus newer MoGe-3, DA3, ZeroPlane and ScaleLSD. DSINE, Omnidata and PlaneRCNN were excluded on commercial terms; Careaga–Aksoy Intrinsic is academic-only. PlaneTR/PlaneRecTR/ZeroPlane, HAWP/L-CNN/LETR and ScaleLSD were source-screened, not falsely assigned fixture scores. ELSED's initial missing-CMake failure was resolved: OpenCV core/imgproc and the official detector were built locally, and all eight inputs completed. StableNormal was researched but Marigold was the selected diffusion comparator; no claim of inferior StableNormal quality is made. VGGT now has a separate gated commercial checkpoint, so a blanket “VGGT is non-commercial” conclusion would be wrong.

No server was provisioned. For reference-only cost context, Modal lists T4 at $0.000164/GPU-second and L4 at $0.000222/GPU-second, plus other resources. At hypothetical 0.2–2 billed seconds, GPU-only arithmetic is $0.000033–$0.000444/image; 5–20 seconds is $0.00082–$0.00444. These are **not measured cloud latency or all-in costs** and do not change the on-device recommendation. [Pricing](https://modal.com/pricing).

Deliverables: eight contact sheets, all seven required output pairs plus the detail crop, reference/assisted variants, reproducible scripts, pinned source records, logs/metrics and actual browser evidence. [README.md](README.md) contains commands. Generated weights, venvs and numeric caches remain local and ignored; the scripts and reviewable images are committed. Work is confined to this research worktree; no application source change or deployment was made.
