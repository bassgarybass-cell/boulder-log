# Cutout route-card evaluation

2026-10-21 · local branch `cutout` · round-4 reference `35065fa` · no deployment

The app now renders **real source-pixel cutouts** in the existing F1 card layout.
New routes default to **实物剪影** on charcoal. Explicit stored styles are
preserved; legacy records without a stored style adopt cutout when next saved
in the editor (until then they display the classic style). Detail, thumbnails, both share formats,
original-angle/wall-context view and manual start/top labels work with cutouts.
No additional model or package was installed.

The direction is useful, but **the full quality ambition is not achieved**:
not every support is found, some inherited colour selections are wrong, chalk
and labels remain, and difficult boundaries still have roughness or residual
fringes. These are functioning automatic cutouts, not production-perfect mattes.

My qualitative review of all 19 palette entries is **8 better, 6 same, 5 worse**
versus round 4. This is one developer's visual assessment, not a blind study,
held-out accuracy result, or user acceptance. See the [overview](overview.png),
[large yellow close-up](yellow-volumes-closeup.png), and per-route links below.

## Scope and controlled baseline

The exact colour-first set is retained: yellow-real 5, wall-red-blue 6, WC1 2,
WC2 2, WC3 3, WC4 1. These are **19 detected palette entries, not 19 independently
verified routes**. Clipped neighbouring colours and neutral/shadow entries are
included. No banana or angled/side fixture was evaluated.

The harness reruns the existing Lab/material detector, real q8 SlimSAM,
enrichment, guarded polygon refinement and support probes. Yellow reuses the
existing test's perspective quadrilateral; WC screenshots use the automatic
UI-band cropper. No new per-image coordinates, masks or tuning are in production
code. The close-up crop is the union of automatically found yellow volumes.

Both algorithms receive identical persisted JPEG pixels and selections.
`tests/cutout-regression.ts` extracts the actual `35065fa` source into a temporary
directory without switching branches, checks baseline paths, tones, bounds,
bolts, grid, context and renderer, then recomputes every cutout matte and compares
its alpha byte-for-byte with the saved PNG, using the recorded accepted crop contours. Crop inference itself is exercised live by the batch and UI checks; this deterministic replay does not rerun the neural model. This verifies the comparison's
provenance; it does not verify that the selection is ground truth.

## Method and implementation

1. **Ownership and instances.** Reuse the colour-first detector/SlimSAM decisions,
   material contours, volume separation and knob detector. Capture each material
   contour *before* convex/vector approximation. Same-colour mounted details
   remain visible in their parent volume's actual pixels even when the knob
   detector does not create a separate editable instance. Every resulting hold,
   volume and support receives a 30%-padded crop and another SlimSAM embedding.
   A deep-interior positive point, proposal box and exterior negative points are
   automatic. Candidate masks must meet overlap, predicted confidence and
   dominant-colour agreement, material-purity (including neutral wall growth), and boundary-complexity guards; rejected crops retain the original contour.
   A candidate's perimeter divided by square-root area may grow by at most 15%, limiting ragged new rims. This may also reject a genuinely more complex contour. The full-photo embedding stays available for editor interactions. No automatic roles.
2. **Local trimap.** Rasterize each material contour at persisted-photo resolution.
   A chamfer distance transform constructs certain foreground/background seeds
   and a bounded 2–5 source-pixel unknown band. The foreground core shrinks
   adaptively for very small holds instead of eroding them away completely.
3. **Alpha refinement.** Nearby foreground/background colours estimate mixed-pixel
   coverage with the local compositing equation. Low colour contrast falls back
   to spatial coverage. An O(N) scalar guided filter refines the short edge band;
   core pixels remain opaque and distant background stays exactly transparent.
   This is a practical edge-aware matte heuristic, not a trained matting model
   or a closed-form matting solver.
4. **Ownership cleanup and openings.** The dominant material direction rejects
   incompatible chromatic pixels. Coloured supporting volumes keep their own
   photographed colour; neutral supports exclude strongly coloured mounted
   holds, which are composited separately when selected. Large compact neutral
   islands matching exterior wall colour can become transparent openings, with
   allowance for recess shadow. Strong chromatic material is required for that
   step, protecting warm sunlit neutral faces. Tiny bolts and chalk marks remain.
5. **Restrained cleanup.** Slight guided luminance smoothing, bounded highlight/
   shadow compression, and limited chroma recovery reduce fine texture and pale
   chalk without repainting the object. A TypeScript adaptation of PyMatting's
   multilevel foreground/background estimator removes mixed-edge wall colour;
   only partial-alpha pixels use this correction. Neutral volumes do not receive
   chalk chroma recovery. Lighting direction, broad shadow, logos, many chalk
   marks and all source blur remain. There is no generative inpainting or global
   white-balance calibration, and no aggressive route-wide recolouring.
6. **Composition and persistence.** Worker-side `OffscreenCanvas` encodes serial
   RGBA crops to PNG. Source positions and scale are retained. The existing SVG
   card lays out those embedded PNGs; it does not render vector hold faces or
   bolt symbols in cutout mode. A restrained 0.65-display-pixel outline and
   2-pixel-blur/3-pixel-offset shadow come from SourceAlpha, not vector outlines.
   Context can retain sparse existing line work.
   A versioned cutout cache includes edit time, colour and selection identity;
   saved layers are self-contained and work offline. Initial computation or a cache-invalidating edit needs the SlimSAM model cache or download; reopening an unchanged saved cutout needs no inference. Original photo blobs remain.

The existing geometry stage still computes metadata, manual-marker bounds,
knob instances, grid and optional support/context lines. That is reused code,
not a new vector redraw of the displayed objects. Avoiding unnecessary face
fitting in a future dedicated native selector could reduce CPU cost.

## Failure-driven guard changes

An intermediate crop run added neutral wall beside small yellow holds despite
high SAM scores. The material-purity ratio now rejects that growth. Another run
turned WC2's pink disk into a ragged star-like contour and chewed into the large
teal shell. The scale-invariant boundary-complexity guard rejects severe perimeter growth
instead of treating model confidence as truth. It catches the pink-disk failure
but does not reject every bad boundary: the teal shell still has conspicuous
bites in its rim and is rated Same, not Better. Neutral yellow-photo support
faces also exposed a mistaken hole rule: hole recovery now requires strongly
chromatic material, and neutral volumes are exempt from chalk recolouring.
These changes are generic rules developed on this evaluation set, not held-out
proof. Final images and measurements correspond to the guarded pipeline.

## Support-photo versus line experiment

Both treatments were rendered for every route with identical selections and
layout. [Side-by-side examples](support-variants.png) show yellow, pink-on-black,
and green-on-grey cases. `support-lines.png` exists for each of the 19 entries.

Photo supports are the default: they keep real faces and make the relationship
between a small hold and its supporting surface explicit. Lines reduce visual
clutter and hide chalk/lighting, but they also lose real depth and inherit the
old face-fit mistakes. Neither option recovers a missing support. The original-
angle view keeps sparse context lines; route/support objects are still cutouts.

## Per-route review

“Same” means the overall tradeoff is inconclusive, not byte-identical output.
Source fidelity is judged alongside silhouette, inventory and charcoal contrast.

| Image / colour | Verdict | Observed result and limitation |
| --- | --- | --- |
| [yellow-real / yellow](yellow-real/yellow/comparison.png) | **Better** | Real inset faces, four separately detected knobs, and the worn top-mounted feature on the right volume remain visible. Five-face grey support and real bolts are retained. Texture, stickers and mild edge roughness remain. |
| [yellow-real / green](yellow-real/green/comparison.png) | **Worse** | Clipped green route remains incomplete; a tiny inherited selection is nearly white in the photo and the shaded green holds lose readability. Neutral support is more photographic but does not fix ownership. |
| [yellow-real / teal](yellow-real/teal/comparison.png) | **Better** | Rounded bodies replace false planar geometry. Real sunlight transition survives; the long body's boundary still has a notch and visible roughness. |
| [yellow-real / pink](yellow-real/pink/comparison.png) | **Same** | The original pale surface and bolt are preserved, but the enlarged cropped hold is softer and less clean than the strong vector baseline. |
| [yellow-real / grey](yellow-real/grey/comparison.png) | **Worse** | Neutral selection remains only a partial support. Rough boundary, residual green fringe around an excluded hold and photographed wall-like texture are more distracting at this magnification. |
| [wall-red-blue / pink](wall-red-blue/pink/comparison.png) | **Same** | Real supporting facets and pink holds read correctly, but black volumes are very dark on charcoal and chalk/logos remain. More faithful surface form offsets lower graphic clarity. |
| [wall-red-blue / green](wall-red-blue/green/comparison.png) | **Better** | The right cluster separates visually into two photographed holds; left clipped shells retain their real forms instead of invented flat faces. Ownership/cropping is unchanged. |
| [wall-red-blue / blue](wall-red-blue/blue/comparison.png) | **Better** | Blue pockets and rounded bodies retain actual depth instead of false apex/pocket fits. Red supporting volumes retain their photographed colour; small occluded blue pieces are still incomplete. |
| [wall-red-blue / black](wall-red-blue/black/comparison.png) | **Worse** | Dark shells nearly disappear on charcoal; neutral/shadow fragments remain incomplete and ragged. A dark blue-looking fragment inherited from the black selection exposes unresolved colour ownership. |
| [wall-red-blue / red](wall-red-blue/red/comparison.png) | **Better** | Removes the broad convex bridge across real empty space and keeps the complex red folds, pockets and facets. Touching bodies are not all independent instances and chalk/logos remain. |
| [wall-red-blue / teal](wall-red-blue/teal/comparison.png) | **Same** | Real rounded form and shading improve on the false faceted polygon, but the crop-refined rim has conspicuous bites and roughness. The 15% boundary-complexity guard does not reject this failure; overall the tradeoff is inconclusive. |
| [wc-render-1 / teal](wc-render-1/teal/comparison.png) | **Better** | Upper curved holds no longer acquire a false polygonal pocket; lower cluster and teal holds on purple supports retain their real form. Support colour is explicitly preserved. |
| [wc-render-1 / purple](wc-render-1/purple/comparison.png) | **Better** | Original concavities, real folds and bolt holes replace invented face divisions. Other-colour mounted holds are cut away, leaving transparent occlusion holes rather than fabricated purple material. |
| [wc-render-2 / pink](wc-render-2/pink/comparison.png) | **Same** | Real pink disk and tiny holds survive; curved supporting black bodies improve in shape but lose charcoal contrast. The flat pink source has little recoverable shading. |
| [wc-render-2 / black](wc-render-2/black/comparison.png) | **Same** | Actual curved silhouettes replace an incorrect apex, but dark photographic material and remaining chalk make the charcoal card less legible. No inventory improvement. |
| [wc-render-3 / green](wc-render-3/green/comparison.png) | **Same** | Actual support faces and green holds are visible, but inherited fragmented/missing lower supports, uneven lighting and rough boundaries prevent a clear overall gain. |
| [wc-render-3 / black](wc-render-3/black/comparison.png) | **Worse** | Inherited neutral/shadow selections turn into soft brownish fragments. They are not a confirmed separate black route, and source texture cannot correct that classification. |
| [wc-render-3 / grey](wc-render-3/grey/comparison.png) | **Worse** | Neutral bodies remain fragmented; cut-away coloured holds leave occlusion holes and ragged boundaries. Cleaner vector facets were easier to read. |
| [wc-render-4 / red](wc-render-4/red/comparison.png) | **Better** | Real ring/recess geometry, source highlights and curved forms replace solid red polygons. The upper grey support is still missing. The large upper opening is recovered, while smaller neutral central disks remain ambiguous; shaded wall versus neutral material is not reliably resolved. |


## Yellow-volume finding

[Close-up](yellow-volumes-closeup.png): both inset hexagonal bodies, the four
existing separately identified knobs, and the small worn feature at the top of
the right volume survive as source pixels. The latter was absent from the
round-4 redraw. The crop-SAM pass retains the original contour whenever its
mask grows onto neutral wall, changes material purity, or loses too much of
the proposal. The geometric inventory remains **12 hold shapes, two route
volumes and one support**; preserving an additional feature in the parent
texture is **not** a claim that a new independently selectable hold was detected.
The editor still stores eight original selection regions (some are split during
rendering); the derived knobs are not new independently editable records. The
UI count therefore differs from the rendered-shape inventory. Some stickers/dirt
remain and the outer boundaries are not perfectly smooth.

## Research, components and licences

| Component | Choice, source and commercial-use licence |
| --- | --- |
| Existing SlimSAM q8 | Reused as the lightweight mask/selection model. [SlimSAM paper](https://arxiv.org/abs/2312.05284), [authors' repository](https://github.com/czg1225/SlimSAM), [actual Xenova ONNX model card](https://huggingface.co/Xenova/slimsam-77-uniform). The distributed weights declare **Apache-2.0**; the exact local files are hash-verified by the existing cache helper. No authors' Python implementation was copied into this change. |
| Guided filtering | Original TypeScript implementation of the scalar local-linear equations and box means from [He, Sun and Tang, Guided Image Filtering, ECCV 2010](https://people.csail.mit.edu/kaiming/eccv10/index.html). Linear-time operations suit small crop-local native/CPU implementations; no research code or extra model is redistributed. |
| Foreground estimation | TypeScript adaptation of [PyMatting estimate_foreground_ml](https://pymatting.github.io/foreground.html), [source](https://github.com/pymatting/pymatting/blob/master/pymatting/foreground/estimate_foreground_ml.py), **MIT**. Nearest-neighbour pyramid and serial local 2×2 foreground/background solves; default regularization and iteration counts. [Redistributed licence](PyMatting-LICENSE.txt). No Python runtime dependency. |
| Runtime | Existing [Transformers.js](https://github.com/huggingface/transformers.js) **Apache-2.0**, [ONNX Runtime](https://github.com/microsoft/onnxruntime) **MIT**. SlimSAM runs via WASM in this measured path; the matte is ordinary CPU code in a Web Worker. |
| Prior depth/lines | Existing [Depth Anything V2 Small](https://github.com/DepthAnything/Depth-Anything-V2) **Apache-2.0** and [DeepLSD](https://github.com/cvg/DeepLSD) code/models **MIT** remain available to the colour-first style. They are **not loaded or executed by cutout**. Base/Large/Giant DA2 variants are not used. [Existing DeepLSD notice](../colorfirst/DeepLSD-LICENSE.txt). |
| Alternatives considered | [MobileSAM](https://github.com/ChaoningZhang/MobileSAM), [EfficientSAM](https://github.com/yformer/EfficientSAM), and [ViTMatte](https://github.com/hustvl/ViTMatte) were researched. The supplied `RESEARCH.md` was read after it arrived during implementation; its no-training decision supersedes the proposed training alternative. Light HQ-SAM and Apple SAM 2.1 Tiny remain references only. No substitute checkpoint was downloaded or benchmarked. SlimSAM is already integrated and compact; replacing it would not by itself establish accurate alpha or colour ownership. ViTMatte requires a trimap and another inference stage; its repository is MIT, but no claim is made that any unshipped checkpoint is licensed/validated for this application. |

No non-commercial model, large reference model, remote image API, or added
npm/Python dependency participates in these outputs. Existing dependency licence
and notice obligations still apply when packaging the app commercially.

## Remaining problems and acceptance boundary

- **Detection is not complete.** The upper grey support under a red WC4 hold is
  absent. Colour-first's depth-based support recovery is not part of this lighter
  path, so that earlier gain is not retained. Other unmounted volumes are only
  context, and WC3's broad lower support is fragmented. No zero-false-positive or
  full-recall claim is justified.
- **Ownership is imperfect.** Neutral/shadow palette entries can represent parts
  of another colour's body; the small pale “green” fragment and a dark-blue-looking
  “black” fragment remain. The matte refines a proposal, not its semantic truth.
  Coloured *support bodies* are intentional and preserve their source colour;
  unrelated coloured *holds* are excluded where the local material test resolves
  them. Transparent occlusion holes do not reconstruct unseen support material.
- **Alpha is still heuristic.** Low-contrast wall/volume boundaries, partial
  crops, soft focus and compression leave waviness, speckles and occasional
  fringes. A neutral surface inside a coloured body can resemble an opening;
  a deeply shadowed opening can resemble material. The ring tests establish
  useful behaviours, not universal topology correctness.
- **Cleanup is modest.** Chalk on black holds, stickers on yellow volumes, logos,
  t-nut texture on supports and hard sunlight remain. Removing all of them
  without erasing real form would need stronger material/illumination modelling.
  The requested subtle synthetic outline/shadow improves separation, but cannot repair an inaccurate mask.
- **Charcoal is not ideal for dark routes.** The paper background remains
  available, but all primary comparisons deliberately use the same F1 charcoal
  treatment. This hurts black-route readability and is reflected in the ratings.
- **Crop-SAM is expensive.** Every material instance repeats the image encoder,
  including candidates ultimately rejected by the guards. Metadata/background
  edits currently invalidate the cutout cache too. Native acceleration and finer
  cache invalidation remain needed; no mobile responsiveness claim is made.
- **No native/phone acceptance yet.** The implementation uses portable numerical
  operations and an existing small model, but this repository is still a web
  app. Native model conversion, memory limits, thermal behaviour, real phone
  throughput and sustained interaction remain unmeasured.

The six fixtures informed development and review. There are no hand-labelled
alpha masks or independent instance annotations, so no IoU, SAD, precision or
recall score is reported. Matte pixel counts and retained fractions in the audit
JSON are diagnostics, not accuracy measurements.

## Model sizes and measured desktop performance

Exact file sizes and SHA-256 hashes are in [models.json](models.json).

| Weights / runtime | Decimal MB | Loaded for cutout? |
| --- | ---: | --- |
| SlimSAM q8 image encoder | 8.882 | Yes, during selection and per-object crops |
| SlimSAM q8 prompt encoder + mask decoder | 4.904 | Yes, during selection and per-object crops |
| **Active neural weights** | **13.786** | Existing model only |
| Additional cutout/matting weights | **0** | None |
| Transformers.js matching WASM runtime | 21.596 | Existing runtime |
| DeepLSD dense fields | 34.306 | No; optional colour-first style |
| DA2 Small FP16 / q8 | 49.642 / 27.259 | No; optional colour-first style |

The whole Vite build still includes the ignored local optional-model assets
copied from `public/models`; it is not a 13.8 MB app/download. The table separates
active weights from runtime and packaging. PNG/base64 caches also consume space;
peak process memory was not instrumented. No new dependency was added and the
shared `node_modules` symlink was not reinstalled.

Measured on **Apple M5 Pro, 48 GiB RAM, macOS 26.6.1**, Chrome
155.0.8059.85, Node 24.19.0. Real SlimSAM WASM runs with verified local
weight/runtime cache; no WebGPU flag or depth/line inference is needed. The final
batch is serial; one observation per route, not a statistical benchmark. First
session preparation includes model initialization, but **excludes model download**.

The final crop experiment accepted **30 of 158** proposed refinements; the
other **128** retained their original material contours. These are guard outcomes,
not an accuracy score. Rejected crops still incur the full image-encoder cost.

| Image | Detection / SAM / enrichment preparation | SAM load + embed | Support enrichment |
| --- | ---: | ---: | ---: |
| yellow-real | 3,369 ms | 1,874 ms | 965 ms |
| wall-red-blue | 2,633 ms | 1,074 ms | 1,094 ms |
| wc-render-1 | 2,328 ms | 1,080 ms | 662 ms |
| wc-render-2 | 1,653 ms | 997 ms | 139 ms |
| wc-render-3 | 1,992 ms | 971 ms | 591 ms |
| wc-render-4 | 1,667 ms | 949 ms | 276 ms |

| Per-route stage | Min | Median | Max |
| --- | ---: | ---: | ---: |
| Reused selection/geometry metadata | 131 ms | 304 ms | 827 ms |
| Crop-level SlimSAM | 1,147 ms | 7,938 ms | 25,519 ms |
| Matte + foreground estimation + cleanup | 10 ms | 83 ms | 503 ms |
| PNG encoding | 3 ms | 13 ms | 41 ms |
| Preparation + all refinement + supports + worker stages | 4,874 ms | 11,045 ms | 28,638 ms |

The matte/PNG stage adds **14–536 ms (median 95 ms)**. Including crop-level
SlimSAM, the new work adds **1.173–25.667 seconds (median 8.055 seconds)**.
The full first-route stage sum is **4.874–28.638 seconds (median 11.045 seconds)**.
Crop embedding dominates. The result is **not ready to promise a responsive
phone experience**; native acceleration, selective reuse and cache work are still
needed. No custom model was trained.

The total includes preparation once for an initial route; subsequent colour
switches reuse the full-photo embedding but currently repeat object-crop
embeddings. It excludes final SVG rasterization, UI scheduling and DB writes.
`routeIncludingExportsMs` in [timings.json](timings.json) includes the audit's
**two** geometry passes and several PNG/SVG exports; it is not end-user latency.
The editor preserves the timestamp used for its cache key, avoiding an immediate
second inference after a new save. Later metadata/background edits still
invalidate that cache and may recompute it.

**Phone estimate, not a measurement:** a 2–5× desktop CPU multiplier gives
roughly **0.03–2.68 seconds** for matte/PNG alone,
**2.3–128.3 seconds** for the added crop-SAM/matte/PNG work,
and **9.7–143.2 seconds** for the complete first-route
stage sum with weights already available. This is a broad planning assumption,
not a hardware-derived prediction. Native acceleration may improve it; older
hardware or thermal limits may worsen it. Downloads are additional. There is
no sub-1.5-second phone claim.
