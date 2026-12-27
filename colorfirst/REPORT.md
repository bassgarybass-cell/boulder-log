# Colour-first evaluation

2026-10-21 · baseline `35065fa` · local `color-first` worktree · no deployment

**The implementation works as an optional app style, but it is not a general
replacement for round 4.** My visual assessment of all 19 palette entries is
**6 better, 6 same, 7 worse**. Curved teal bodies and a missing mounted support
benefit; several genuine planar volumes lose useful face contrast. The
sub-1.5-second phone target is **not met or validated**.

The yellow regression remains intact: **12 holds**, **two separate inset
hexagonal volumes**, and the grey support's **five vertex-connected faces**.
The baseline comparison is controlled: identical persisted JPEG pixels,
selections, supports and context are replayed through actual commit `35065fa`.
It is not a comparison between unrelated historic screenshots.

Open the [overview](overview.png), [six analysis photographs](inputs-overview.jpg),
or an enlarged audit linked below. I inspected the final six wall comparison
sheets, all 19 structure/photo overlays, enlarged yellow/WC4 and difficult
curved/planar cases, the CPU card, and the actual app/export screenshots.
The ratings are my qualitative image review; there is no blind reviewer or
held-out dataset.

## Scope and preparation

Only the six requested frontal fixtures were evaluated. `wall-banana.jpg` was
not loaded. The actual `yellow-real.png` file is an uncorrected camera image, so
the harness applies the existing yellow UI test's wall quadrilateral. This
produces a 1165×1490 analysis image. The quadrilateral exists only in tests.
`wall-red-blue.jpg` is 1440×1920. The four WC screenshots have their dark phone
UI bands removed by the existing cropper, yielding 942×943 analysis images.
Small carousel badges inside the photo remain; no manual object masks were
added. [Detector/correction example](yellow-real/detection.json).

Every current palette entry is included: yellow 5, red-blue 6, WC1 2, WC2 2,
WC3 3, WC4 1. Adjacent cropped colours and neutral/shadow palette entries are
evaluated rather than silently omitted. They are **not all confirmed routes**.
All selected holds retain role `route`; the algorithm never assigns start/top.

## What is combined, and what actually produced the image

| Part | Implementation and observed outcome |
| --- | --- |
| Palette / ownership | Existing Lab colour detector, material cleanup, enrichment and q8 SlimSAM remain the source of selections. Depth does not assign route colours. |
| Existing instances / knobs | Existing material separation and knob detector are retained. Both yellow volumes and all four mounted knobs survive. |
| Reliable geometry | Round-4 pockets and strong apex fits are retained before depth recovery. A line-supported planar path is also available. The yellow face paths are exactly unchanged. |
| New form | DA2 Small predicts relative inverse depth. A robust plane fitted around each object removes wall tilt. Bounded, smoothed pseudo-normals feed fixed top-left lighting and up to three vector tone levels. These are illustrative normals, not calibrated 3D geometry. |
| Uncertainty | Tiny/unresolved holds retain photo-derived tones. Uncertain noncurved volumes lose speculative hard partitions. This avoids some false cuts but also removes real face detail. |
| Smooth boundaries | Curved contours use cubic Béziers; planar outlines retain line fits. A material contour can replace a convex bridge across a gap. Tone regions are clipped by the SVG outline. |
| Neutral supports | Existing support probes remain first choice. New proposals require local neutral-material contrast, depth relief, an uncovered chromatic hold, bounded area, and no overlap with an existing support. WC4 gains one support. |
| Structure | Actual DeepLSD distance/direction fields propose lines; object masks, colour and depth-slope changes filter them. At most three remain. The original-angle renderer and faint context outlines are preserved. |
| App / sharing | Persisted **经典几何 / 色彩立体** buttons in detail and share views; original remains default. SVG detail, charcoal 9:16 export, photo mode and manual roles remain available. |

The new style produced **159 route/support shapes** across the 19 cards:
62 depth-soft, 52 photo-fallback, 20 round4-pocket, 12 round4-apex,
12 flat-uncertain, and 1 round4-lines. Context outlines are excluded from these
counts. Each output shape has provenance, relief/noise diagnostics and an
explicit `corroborated` or `unresolved` state. There are **80 corroborated and
79 unresolved**, not 159 depth-confirmed objects. See [timings/provenance](timings.json)
and each route's `geo-output.json`.

The field model is the real Strategy-C DeepLSD network. The browser uses a small
field-guided Hough/segment extractor instead of Strategy C's `pytlsd`/NFA
postprocessor and Ceres stack. Consequently, Strategy C's reported **9/10 grey
edges is not a result of this browser implementation**. The five yellow support
faces come from round 4, not a new DeepLSD face graph.

## Per-route assessment

“Same” means no material overall quality gain, not byte-identical output.
Counts list **retained round-4 geometry / depth-soft / photo-fallback /
flat-uncertain** shapes. Route and supporting shapes are counted together.

| Image / palette entry | Verdict | Counts | Visual evidence and remaining problem |
| --- | --- | --- | --- |
| [Yellow / yellow](yellow-real/yellow/audit.jpg) | **Same** | 3 / 6 / 6 / 0 | Both pockets, five support faces and all 12 holds are preserved. Six small holds receive new tones; the strong baseline was already good. |
| [Yellow / green](yellow-real/green/audit.jpg) | **Worse** | 0 / 3 / 2 / 0 | Adjacent clipped route only. The neutral body's angular silhouette remains, but soft bands weaken its planar reading. Tiny green fragment remains. |
| [Yellow / teal](yellow-real/teal/audit.jpg) | **Better** | 0 / 2 / 0 / 0 | Clipped vertical body now has a curved material outline and soft form instead of a false faceted slab. Shade bands remain somewhat lumpy. |
| [Yellow / pink](yellow-real/pink/audit.jpg) | **Worse** | 0 / 1 / 0 / 0 | The partial pink hold remains selected, but the new uneven bands are less clean than the original smooth tones. |
| [Yellow / grey](yellow-real/grey/audit.jpg) | **Worse** | 0 / 1 / 0 / 0 | Same neutral body outline; local depth is unresolved and soft bands obscure its plausible planar face division. This is a neutral palette sample, not a route claim. |
| [Red-blue / pink](wall-red-blue/pink/audit.jpg) | **Worse** | 2 / 2 / 9 / 1 | Small pink holds remain. Several supporting black volumes lose useful clean facets, with no compensating inventory gain. |
| [Red-blue / green](wall-red-blue/green/audit.jpg) | **Same** | 0 / 4 / 1 / 0 | Cropped green holds remain recognizable. Shading changes are modest; the partial support does not become more reliable. |
| [Red-blue / blue](wall-red-blue/blue/audit.jpg) | **Better** | 4 / 7 / 3 / 0 | Rounded blue forms read more softly and some false hard partitions disappear. Some large bodies are still angular and their exact topology is unresolved. |
| [Red-blue / black](wall-red-blue/black/audit.jpg) | **Worse** | 5 / 2 / 1 / 6 | Many selected dark surfaces become flat or softly mottled. Existing gaps, wrong small pockets and dark-material ambiguity remain. |
| [Red-blue / red](wall-red-blue/red/audit.jpg) | **Better** | 0 / 5 / 1 / 1 | Material outline stops filling a large gap with a solid convex triangle. This is an outline gain; touching red bodies are still merged and correct planar faces are not recovered. |
| [Red-blue / teal](wall-red-blue/teal/audit.jpg) | **Better** | 0 / 2 / 1 / 0 | Strongest form improvement: the large clipped shell is rounded rather than polygonal, with readable broad tones. The crop prevents full-body assessment. |
| [WC1 / teal](wc-render-1/teal/audit.jpg) | **Same** | 1 / 7 / 6 / 0 | Several rounded holds improve, but the upper angular/pocket mistake persists; tiny holds and material separation are not fully solved. |
| [WC1 / purple](wc-render-1/purple/audit.jpg) | **Same** | 4 / 1 / 2 / 0 | Major pyramid faces remain. The lower selected body is flatter; no clear net improvement over the strong planar baseline. |
| [WC2 / pink](wc-render-2/pink/audit.jpg) | **Same** | 1 / 1 / 4 / 0 | The main pink hold and small selections are retained. A supporting black body has cleaner tone, but route inventory is unchanged. |
| [WC2 / black](wc-render-2/black/audit.jpg) | **Better** | 1 / 4 / 0 / 0 | Four curved bodies have simpler broad tones rather than chalk/shadow speckles. One falsely angular retained apex remains. |
| [WC3 / green](wc-render-3/green/audit.jpg) | **Worse** | 5 / 3 / 13 / 3 | Holds remain, and the false wall-support additions found during development are gone. Several real support faces flatten; the broad lower support is still incomplete. |
| [WC3 / black](wc-render-3/black/audit.jpg) | **Same** | 3 / 0 / 0 / 0 | Retained dark/shadow-side selections and old pocket fits. No improved ownership evidence; not a separately confirmed black route. |
| [WC3 / grey](wc-render-3/grey/audit.jpg) | **Worse** | 4 / 4 / 0 / 1 | Several genuine planar bodies acquire irregular soft patches. Split fragments and missing lower context persist. |
| [WC4 / red](wc-render-4/red/audit.jpg) | **Better** | 0 / 7 / 3 / 0 | Adds the upper grey body beneath the small red hold and preserves rounded red silhouettes. New support uses conservative shading, not an invented pocket. Dual-texture rings/recesses and the unmounted right grey wedge remain missing. |

## What did not work

**Two-way confirmation is partial.** A mandatory depth veto would delete real
small holds. This implementation therefore preserves unresolved selections
instead of promising automatic removal of every painted mark, tape or sign.
No new blanket “flat means false” rejection is enabled. The audit's rejected
list is empty in this batch. The orange stripes were mostly excluded by the
existing colour/material logic; that is not a demonstrated new depth success.

**Recovery/splitting mechanisms are implemented, but not established by these
photos.** Bounded colour/depth edge growth and a narrow-neck/two-bump splitter
pass positive/negative synthetic tests. They contributed **zero recovered edge
pixels and zero additional instance splits** to these final 19 outputs.
The red touching-volume problem remains. WC4's **one additional neutral support**
is the only new support recovery accepted in the final batch.

**Preservation can also preserve mistakes.** The broad pocket prior keeps a
false pocket on WC1's upper teal form; an apex on WC2's black shape remains
too angular. Conversely, conservative planar validation rejects some real
faces in WC3. A low-resolution depth field plus exterior line agreement is
insufficient to settle all these cases. The original style remains the default
because the new arbitration is not consistently better.

**Sparse wall lines are not a complete wall model.** Corrected yellow retains
zero new wall lines, avoiding its strong sunlight boundary but also missing
real structure. Other images retain up to three; these often describe an outer
wall edge or floor boundary rather than an internal fold. WC1/WC4 still have
redundant-looking lower boundary segments. There is no verified wall/floor
segmentation or new line-recall score. Inspect each `structure-audit.jpg`.

The six fixtures were used for development and review. The guards against
absorbing existing supports fixed a real false-positive found in WC3, but
these results must not be reported as generalization accuracy.

## Size, licences and performance

All sizes below are decimal MB of neural weights, not compressed download size
or peak memory:

| Selected component | WebGPU | WebAssembly |
| --- | ---: | ---: |
| DA2 Small | 49.642 FP16 | 27.259 quantized |
| DeepLSD dense fields | 34.306 FP32 | 34.306 FP32 |
| Existing SlimSAM encoder + decoder | 13.786 q8 | 13.786 q8 |
| **Active weight total** | **97.734 MB** | **75.351 MB** |

Only one DA2 precision is loaded. Both alternatives are present in the local
build directory. Runtime WASM alone adds **21.596 MB**, with additional JS and
application assets, so **the whole app/download is not below 100 MB**.
Peak memory was not measured. The native ~17 MB DeepLSD / ~50 MB DA2 packages
from earlier work are not shipped or executed by this web implementation.

DA2 Small is Apache-2.0 in the [official model card](https://huggingface.co/depth-anything/Depth-Anything-V2-Small)
and [pinned ONNX repository](https://huggingface.co/onnx-community/depth-anything-v2-small).
DeepLSD's [official repository](https://github.com/cvg/DeepLSD) licenses code and
models under MIT; a copy is included as [DeepLSD-LICENSE.txt](DeepLSD-LICENSE.txt).
Existing [SlimSAM weights](https://huggingface.co/Xenova/slimsam-77-uniform)
are Apache-2.0. These licences permit commercial use subject to their licence
and notice requirements. Exact revisions, hashes, bytes and export parity are
in [models.json](models.json). DeepLSD ONNX/PyTorch maximum absolute differences
on the seeded export check were 0.0000086 distance units and 0.00636 radians.

Measured on **Apple M5 Pro, 48 GiB RAM, macOS 26.6.1, Chrome 155.0.8059.85**.
Browser work used actual models and production worker bundles. The final six
image batch was serial. DA2/DeepLSD weights were served locally. The final run
did **not** set the optional `BOULDER_MODEL_CACHE` variable: SlimSAM used its
normal network/cache path, and its first load includes any remote weight/runtime
fetching. That fetch duration was not measured separately. There is one final
sample per image, not a statistical benchmark.
The WebGPU test launch uses Chrome's `--enable-unsafe-webgpu` flag; capability
and performance on a user's phone/browser have not been established.

| Image | Colour/SAM + model preparation | DA2 forward | DeepLSD forward |
| --- | ---: | ---: | ---: |
| Corrected yellow, first session | 9,141 ms | 65 ms | 115 ms |
| Red-blue | 2,050 ms | 39 ms | 105 ms |
| WC1 | 2,015 ms | 51 ms | 110 ms |
| WC2 | 1,393 ms | 49 ms | 104 ms |
| WC3 | 1,901 ms | 49 ms | 104 ms |
| WC4 | 1,607 ms | 50 ms | 104 ms |

The first neural session loaded in 1,637 ms; its depth/line pipeline total was
1,833 ms. Warm depth/line totals were 158–169 ms. Preparation is wall-clock time
with inference and existing colour/SAM work overlapping: do not add its model
columns again. Yellow's first SAM load/embed, including any download, took
8,025 ms, dominating that row. It must not be interpreted as 8 seconds of neural
computation.

New geometry took **154–982 ms, median 286 ms**, versus original geometry
**123–725 ms, median 258 ms**. Per-route SAM refinement took 27–401 ms and
support probes 0–347 ms. Adding preparation, route refinement, support probes
and new geometry gives **1.785–10.292 s, median 2.956 s**. This stage sum excludes
PNG export, message transfer and UI scheduling; it is not a full interaction
latency benchmark. Later colours reuse image evidence; the first-photo cost
is not incurred for every colour switch.

The separate **real CPU/WebAssembly WC4 smoke run** used quantized DA2:
716 ms depth + 1,754 ms DeepLSD, 1,301 ms session loading, 3,784 ms total
model processing, 8,290 ms overall preparation and 323 ms geometry.
It recovered the same support and rendered a valid card.
[CPU timings](wasm/timings.json) · [CPU card](wasm/wc-render-4/red/share-charcoal-9x16.png).
This is functional fallback evidence, **not phone acceptance**.

## Validation and delivery

The [reproduction guide](README.md) gives setup/build/test commands.
Model binaries are prepared locally and intentionally not committed.

- **33 unit tests pass:** all 24 existing geometry tests plus 9 depth/line/
  recovery tests, including tilted planes, tiny unresolved holds, noise
  amplification, shadow-independent depth tones, neck splits and support overlap.
- **19/19 artifact checks pass:** all palette entries, correction/crops,
  finite vectors, provenance, manual roles, sparse lines, WC4 support and
  yellow topology. [checks.json](checks.json).
- **19/19 controlled comparisons pass:** original style's rendered paths,
  tones, bolts, bounds, context and t-nut grid match actual `35065fa`; current
  learned outputs replay from the saved real model fields.
  [regression.json](regression.json).
- Existing yellow UI test passes all **20 checks**, including manual role
  editing, the 12-hold inventory, five faces and card exports. Existing
  screenshot/volume-only/original-angle UI flow passes.
- New UI checks cover persisted style, both toggles, real model inference,
  unchanged yellow inventory, 1080×1920 export, reload, cached offline use and
  recovery to classic mode when uncached models are unavailable.
  [UI checks](ui/checks.json) · [detail](ui/detail-colorfirst.png) ·
  [share](ui/share-colorfirst.png).
- TypeScript/production build succeeds. Lint exits successfully with 23
  pre-existing warnings in unchanged files; no new-file lint warnings.
  Vite retains its existing ineffective-dynamic-import notices.

The older broad v2/round3 runners include photographs outside this task's allowed
six-image set (including the explicitly excluded banana in round3), so those
whole runners were not executed. Their applicable unit/UI coverage and the
controlled frontal baseline comparisons above were run instead. No claim is
made that every historical command was rerun.

The first missing-model UI test intercepted the network but overlooked the
service worker's second weight cache; it correctly did not trigger a failure.
The corrected test removes weight responses from all test-context caches and
goes offline, then verifies the error and classic-mode recovery. Visual review
also caught a missing colour field in the seeded UI test; the fixture now
explicitly supplies yellow. Neither issue required changing app behaviour.

The initial critique was written before implementation in [PLAN.md](PLAN.md).
The report, all 19 new cards and baselines, SVGs, comparisons, actual compressed
neural fields, timings and validation are local artifacts in this directory.
No deployment or source/artifact changes to `../boulder-log` were performed.
The local commit uses the repository's normal shared Git metadata.
