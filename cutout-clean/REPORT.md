# Clean photographic route cutouts

2026-10-22 · branch `cutout-clean` · comparison: strategy 2, `fb28e3a`.

The implementation and all 21 route comparisons are local. This improves several
specific errors; it is **not a complete semantic hold detector or a guarantee of
halo-free extraction**. The per-route verdicts and remaining-error lists below
are development-set visual review, not held-out accuracy or measured recall.

## What changed

- Reuse the existing colour-first SlimSAM support probes before colour assignment.
  In particular, reflective black bowls receive independent material ownership.
  Interior colour statistics now retain near-black pixels instead of estimating a
  black object's colour from its brighter reflections. Neutral masks can reconcile
  with black ownership/dark-body evidence while retaining their specular pixels.
- Keep the colour-independent 16 × 16 grid. Add probes for uncovered colour blobs
  and compact, low-chroma dark components with local wall contrast. The latter
  reject tiny bolt holes, seams and thin objects by area, thickness and shape.
  Dark components are **prompts only**, not automatically exported masks. New
  unowned dark masks need SAM confidence, compactness and dark-material evidence;
  a convex material envelope rejects objects outside the observed wall region.
- Apply border-connected-sheet, broad-neutral-region and bright exterior-strip
  rejection to both SAM masks and detector fallbacks. Weakly coloured border
  regions also receive the wall veto. Exterior masks without coloured holds can
  veto nested roof/camera objects. The neutral area ceiling remains 5% of the
  image; this deliberately trades some large-volume recall for fewer wall panels.
  These are image/colour/shape rules, **not a semantic wall mask**.
- Split foreign saturated colours out of each low-resolution proposal and gate
  them again at native resolution. Independent proposals retain the other route's
  objects. The original SAM silhouette and its bounds are preserved separately for mounting/containment, so removing a mounted foreign-colour hold cannot erase its attachment evidence. Filling holes is restricted to containment analysis. The exported
  foreground never fills foreign-hold holes with invented material.
- Associate supports through containment or strong local contact. Only a
  sufficiently large carrier can qualify. Contact-only association needs an
  independently owned route object; grey carriers permit tiny mounted holds and edge contact,
  while differently coloured carriers need stronger contact. A neighbouring
  small red hold cannot become the black route's volume merely by being grouped
  with a black hold in one SAM proposal.
- Replace global foreground-colour propagation in the cutout path with a local
  trimap. Erosion is capped per connected component so tiny isolated holds keep a
  core. Prefer foreground seeds consistent with each object's own material.
  Propagate nearest confident foreground/background samples, estimate alpha from
  their RGB mixing line, and use the existing RGB scalar guided filters for
  uncertain low-contrast boundaries and final smoothing. Off-line neutral shadow
  pixels beside chromatic material are downweighted. Tiny newly exposed alpha
  fragments are removed with a threshold capped by their original component's
  area. This is a small classic approximation, not closed-form matting or the
  full RGB covariance guided filter.
- Unmix edge RGB locally and bound it around the object's interior colour. Opaque
  texture stays photographic; the existing mild gain/chalk adjustment remains.
  Remove the decorative white outline and drop shadow, which otherwise create
  apparent light/dark rims on paper. A verified owned object can override a
  mistaken graphics exclusion; this was necessary for the shiny bowls.
- Add newly found unowned small holds to automatic colour selections while respecting deleted known blobs, empty selections and explicit manually drawn subsets. The batch evaluates the complete automatic route; authored app subsets can intentionally differ.
- Force cutout cards, detail views and shares to the uniform `#EEEBE4` paper theme,
  including old stored charcoal preferences; hide the cutout background toggle.
  Cache version **2** invalidates previous rendered cutouts. Existing optional
  original-angle wall lines are unchanged. Review panels composite the foreground
  directly on uniform paper without these lines.

There are no fixture names, authored image coordinates, per-photo thresholds,
model training, new runtime dependencies, or additional model weights in these
rules. The evaluation retains the existing yellow-real rectification quad.
Start/top roles remain manual. No redraw implementation was added or improved.

## Review protocol and files

Exactly the 19 entries from `colorfirst/review.json`, plus newwall blue and black.
`tests/colorfirst-batch.mjs` now includes the new fixture without a quad and emits
its expected blue/black route outputs in `colorfirst/newwall/`. The newwall photo
SHA-256 matches the supplied reference's corrected photo byte for byte.

Each `<wall>/<colour>/comparison.png` shows **original | fb28e3a cutout | new
cutout**, at identical full-photo coordinates on paper. `baseline.png` changes
only the old transparent image's presentation background; its old outline and
shadow remain part of the baseline. The 19 original RGBA hashes are checked
against Git's `fb28e3a` objects. Newwall's supplied baseline was copied read-only
into `reference/newwall/`, with hashes and source provenance. Nothing in the
external reference directory was modified.

`edge-1.png` … `edge-3.png` and `edges.png` provide 63 enlarged edge crops. Their
locations are computed from local colour residuals/soft alpha: a worst old fringe,
a retained edge, and another spatially separated difficult old edge. They are
not hand-picked coordinates or acceptance masks. Nearest-neighbour enlargement
makes native pixel defects visible. `overview.png` contains all 21 comparisons.
`rgba.png`, `matte.png`, `audit.json`, wall-level proposals/segments and
`evidence.json` preserve the underlying result, rejection reasons and timing.

Counts in `review.json` are **mask nodes, not physical hold counts**. Nested or
partially overlapping masks can describe one object; union rendering prevents
repeated opacity. Rejected counts are photo-wide candidate eligibility decisions,
repeated for each route of that photo. Other-colour accepted masks are counted
separately, not falsely described as rejected objects.

<!-- RESULTS -->

## Per-route visual review

**7 better** / **9 same** / **5 worse** versus strategy 2. These include inventory, support association and edge quality, not just fewer halos.

| Photo / colour | Verdict | Selected + supports | Rejected candidates | Reason |
|---|---|---:|---:|---|
| [yellow-real / yellow](yellow-real/yellow/comparison.png) | better | 14 + 2 | 28 | The two yellow volumes, mounted fittings and grey carrier remain; the broad decorative fringe is reduced, although several small-hold edges still have shadow tongues. |
| [yellow-real / green](yellow-real/green/comparison.png) | same | 3 + 0 | 28 | The same clipped neighbouring-route samples remain, with no convincing inventory gain; the pale upper-left fragment is still questionable. |
| [yellow-real / teal](yellow-real/teal/comparison.png) | worse | 2 + 0 | 28 | The clipped teal bodies remain, but chalked/low-contrast portions acquire holes and chewed lips; reduced halo does not compensate for those losses. |
| [yellow-real / pink](yellow-real/pink/comparison.png) | same | 1 + 0 | 28 | The same cropped pink crescent survives; the large silhouette is similar and the chalked edge is still imperfect. |
| [yellow-real / grey](yellow-real/grey/comparison.png) | same | 2 + 0 | 28 | The same left neutral carrier is retained with holes for foreign holds; the other grey body remains missing. |
| [wall-red-blue / pink](wall-red-blue/pink/comparison.png) | same | 9 + 6 | 54 | The small pink selections and dark carriers remain, but imperfect support association and thin boundary remnants prevent a clear net gain. |
| [wall-red-blue / green](wall-red-blue/green/comparison.png) | worse | 4 + 0 | 54 | The left clipped green forms lose portions of their bright surface/lips; cleaning the fringe does not recover their original coverage. |
| [wall-red-blue / blue](wall-red-blue/blue/comparison.png) | better | 15 + 2 | 54 | Blue edge spill is reduced and the red carriers under tiny mounted blue holds survive the original-silhouette containment fix; crowded small slivers remain. |
| [wall-red-blue / black](wall-red-blue/black/comparison.png) | better | 14 + 0 | 54 | The upper dark carrier is more complete and a lower grey/edge fragment is removed; photographic faces remain fragmented and ownership is still ambiguous. |
| [wall-red-blue / red](wall-red-blue/red/comparison.png) | same | 8 + 0 | 54 | The real red concavities and gaps remain, with a smaller artificial rim; attached fragments and irregular chalked boundaries still limit the gain. |
| [wall-red-blue / teal](wall-red-blue/teal/comparison.png) | same | 1 + 1 | 54 | The main clipped teal shell remains; an additional lower dark carrier is included, but its ownership and the tiny teal fragment are unresolved. |
| [wc-render-1 / teal](wc-render-1/teal/comparison.png) | worse | 10 + 1 | 13 | Most teal holds and the upper purple carrier remain, but the lower purple carrier disappears; edge cleanup does not offset that support loss. |
| [wc-render-1 / purple](wc-render-1/purple/comparison.png) | same | 8 + 0 | 13 | The major purple pyramids and smaller bodies remain; foreign teal holes and rough chalked lips still prevent a decisive improvement. |
| [wc-render-2 / pink](wc-render-2/pink/comparison.png) | worse | 4 + 1 | 19 | The main pink hold and one right-hand black carrier survive, but the second black carrier present in strategy 2 is lost. |
| [wc-render-2 / black](wc-render-2/black/comparison.png) | better | 6 + 0 | 19 | The five dark bodies are preserved and the red tape tail/soft decorative rim is reduced while real texture remains. |
| [wc-render-3 / green](wc-render-3/green/comparison.png) | same | 13 + 8 | 16 | Small green selections and conservative real carriers remain; several sliver/face associations are still missing, so the net result is mixed. |
| [wc-render-3 / black](wc-render-3/black/comparison.png) | worse | 4 + 0 | 16 | The top dark/wood-faced samples lose substantial light material and become more fragmented than strategy 2. |
| [wc-render-3 / grey](wc-render-3/grey/comparison.png) | same | 14 + 1 | 16 | Some lower neutral context is recovered, but split fragments and ragged missing faces remain; there is no clear net gain. |
| [wc-render-4 / red](wc-render-4/red/comparison.png) | better | 10 + 1 | 12 | Real rings/recesses and the upper grey carrier remain, with reduced rim/tape contamination; chalk and some edges are still rough. |
| [newwall / blue](newwall/blue/comparison.png) | better | 14 + 1 | 34 | The sky-blue windows are removed and the real lower grey carrier is included; the main blue holds and small low holds survive. |
| [newwall / black](newwall/black/comparison.png) | better | 15 + 1 | 34 | The dark wall panel and neighbouring red holds are removed; the top and upper-volume shiny bowls and several small black holds are recovered. |

## Remaining inclusions and misses

The visible errors below remain unresolved. Empty per-route arrays mean no additional error was identified at the review scale, not proof of perfect recall or precision. No pixel/instance ground truth was supplied.

- **yellow-real/yellow** — Uncertain: Residual dark/shadow pixels on some yellow hold boundaries; no instance-level recall ground truth.
- **yellow-real/green** — Misses: Grey carrier beneath the tiny central green hold remains absent. Uncertain: Pale upper-left selected fragment may be wall/colour bleed rather than a green hold.
- **yellow-real/teal** — Misses: Parts of the upper clipped teal body's light band and lower teal lip are erased.
- **yellow-real/pink** — Uncertain: Exact silhouette outside the photograph cannot be assessed.
- **yellow-real/grey** — Misses: Right-hand grey body beside the yellow volumes remains absent. Uncertain: This is a neutral palette sample, not an independently confirmed grey route.
- **wall-red-blue/pink** — Uncertain: Tiny pink fragments and thin dark/roof-side remnants are not all confirmed holds; the upper dark silhouette remains incomplete.
- **wall-red-blue/green** — Misses: Parts of the clipped left green forms are lost. Uncertain: Only a partial neighbouring route is visible in this photograph.
- **wall-red-blue/blue** — Uncertain: A tiny dark-blue sliver in the crowded left cluster may be a fragment rather than a separate complete hold.
- **wall-red-blue/black** — Misses: Some light faces/lips of the central dark carriers remain incomplete. Uncertain: Small roof-side/dark fragments are not independently confirmed physical holds.
- **wall-red-blue/red** — Uncertain: Small red/tape-like fragments in the lower cluster remain ambiguous.
- **wall-red-blue/teal** — Misses: The tiny clipped teal piece below the main right-edge shell is reduced/absent. Uncertain: The photograph clips most of this route; The additional lower-right black carrier may support the tiny teal selection, but that association is not independently confirmed.
- **wc-render-1/teal** — Misses: The lower purple carrier beneath a small central teal selection is absent.
- **wc-render-1/purple** — Uncertain: Some tiny purple/edge fragments are incomplete, and physical instance boundaries are not independently labelled.
- **wc-render-2/pink** — Misses: One of the two black bodies beneath the small right-hand pink selection is not retained. Uncertain: Tiny pink samples still depend on detector fallback and may include small marker fragments.
- **wc-render-2/black** — Uncertain: Strong chalk on the black material remains; this is cleanup rather than relighting.
- **wc-render-3/green** — Misses: Several thin central grey carriers/face portions remain missing, leaving some green holds floating. Uncertain: The broad lower carrier remains incomplete; large flat wall regions are deliberately rejected.
- **wc-render-3/black** — Misses: Light wood/brown face portions of the upper selected bodies are erased. Uncertain: This is an ambiguous dark palette entry, not a separately confirmed black route.
- **wc-render-3/grey** — Misses: Several thin central faces and portions of the broad lower neutral context remain incomplete. Uncertain: Additional neutral fragments may be partial volume faces or wall/shadow patches; they are not semantic detections.
- **wc-render-4/red** — Misses: The small right grey wedge touching the red ring is still not included. Uncertain: Narrow tape-like remnants and heavy chalk persist at some red boundaries.
- **newwall/blue** — False inclusions: The small blue route-number badge near the floor remains selected as if it were a hold. Misses: The grey carrier's left/edge faces are incomplete; holes remain where black/red objects were removed. Uncertain: Low-contrast support boundaries remain jagged in places.
- **newwall/black** — False inclusions: A small dark/white route-label fragment near the floor remains. Misses: The upper grey carrier around the recovered shiny bowl is not included; the lower grey carrier is incomplete; The small round black/grey holds just below the upper grey volume are incomplete/absent. Uncertain: Sparse dark fragments below the two shiny bowls remain and may contain neighbour shadow/material; this is not a zero-fringe result.

Residual edge defects include shadow tongues on yellow holds, clipped/chewed chalked lips, some jagged neutral-volume boundaries, and isolated low-chroma dark fragments near neighbouring objects. Transparent holes remain where other-colour holds were removed. Background/foreground ambiguity and colour/material grouping remain unresolved in these areas; successful tests do not establish halo-free production quality.

## Measured desktop timings

Apple M5 Pro; headless Chrome, actual quantized SlimSAM inference, verified warm model files. Each photograph was prepared once and reused across its colours. Stage times are one-run measurements under shared-machine load, not benchmark medians. PNG export, JSON transfer and panel assembly are excluded.

| Photo | Grid + extra | Load/embed (s) | Ownership probes (s) | AMG (s) | Assignment/lines (s) | Mean cleanup/colour (s) |
|---|---:|---:|---:|---:|---:|---:|
| yellow-real | 256 + 9 | 1.84 | 0.83 | 9.83 | 0.13 | 1.91 |
| wall-red-blue | 256 + 47 | 1.04 | 0.97 | 11.90 | 0.27 | 3.14 |
| wc-render-1 | 256 + 5 | 1.10 | 0.66 | 9.79 | 0.25 | 0.84 |
| wc-render-2 | 256 + 7 | 1.12 | 0.15 | 10.02 | 0.12 | 0.82 |
| wc-render-3 | 256 + 18 | 1.14 | 0.66 | 10.46 | 0.33 | 0.84 |
| wc-render-4 | 256 + 2 | 1.08 | 0.29 | 9.81 | 0.12 | 0.84 |
| newwall | 256 + 66 | 1.06 | 3.08 | 12.45 | 0.26 | 3.55 |

No phone runtime or peak-memory measurement was made. The model remains small, but 2048-pixel full-frame colour/alpha/distance arrays and repeated guided filters require substantial temporary memory and keep the main thread busy. This implementation still needs native/device latency and memory testing or ROI tiling before claiming phone readiness.

## Verification

- `npm test`: **53/53 passed**. New coverage includes trimap decontamination against bright/dark/red backgrounds, disconnected object colours, tiny-core preservation, neutral-shadow rejection, wall/exterior rules, colour splitting, shiny-black reconciliation, compact dark candidates versus bolt grids, original mounting silhouettes after colour splitting, automatic versus manual route selections, and paper-theme exports.
- `npm run typecheck`, `npm run lint`, and `npm run build`: passed. Lint retains existing repository React warnings; Vite retains ineffective dynamic-import warnings. No new warning in the cutout modules.
- Real 21-route browser batch: passed, with shared embeddings and recorded AMG/ownership/cleanup timings. All generated roles in the new colour-first route inputs remain `route`.
- `tests/cutout-clean-checks.mjs`: checks the 21 routes, 63 crops, soft alpha, rejection provenance, exact original baseline hashes, recovered large dark bodies, grey carrier, and UI smoke-test results.
- Existing colour-first artifact checks: **21/21 passed**, including automatic newwall correction/roles and unchanged yellow topology.
- UI smoke test: detail, both angle modes sharing the same matte, 9:16 preview, uniform paper/no dark toggle, renderer cache isolation, and no page errors. Rendering/export only; no external share action.

## Components and licences

No new model, npm package, copied third-party implementation or licence was added.

| Component | Source / licence | Change |
|---|---|---|
| Existing quantized SlimSAM-77 | [Model card](https://huggingface.co/Xenova/slimsam-77-uniform), [upstream](https://github.com/czg1225/SlimSAM); Apache-2.0, retained in `../cutout/licenses/SlimSAM-Apache-2.0.txt` | Same pinned encoder/decoder, **13,785,975 bytes** combined. Existing support probes reused. |
| Guided image filtering | [He, Sun & Tang](https://people.csail.mit.edu/kaiming/eccv10/index.html) | Existing independently implemented scalar RGB approximation reused. |
| Local trimap projection, foreground unmixing, wall and colour rules | New project TypeScript code | No external library or model. Linear-size raster operations. |
| Previous multilevel foreground estimator | [PyMatting](https://github.com/pymatting/pymatting/blob/master/LICENSE.md), MIT; retained licence in `../cutout/licenses/PyMatting-MIT.txt` | Existing adaptation remains available; the cutout path now supplies local foreground estimates instead. |
| Evaluation panels | Existing Pillow (HPND) and NumPy (BSD-3-Clause) environment | Python evaluation only, no installation or runtime addition. |

The cutout path does not invoke Depth Anything or DeepLSD. Those existing assets
are used only by the unchanged colour-first evaluation that prepares comparison
inputs. No Ultralytics, RMBG, EdgeSAM, BiRefNet, or custom-trained model was used.

## Reproduce

Use the already present ignored model caches and local Python environment:

```sh
npm test
npm run typecheck
npm run lint
npm run build
./node_modules/.bin/vite build --config tests/vite.cutout.config.ts
./node_modules/.bin/vite preview --outDir .cutout-dist --host 127.0.0.1 --port 4299 --strictPort
```

In another shell in the same worktree:

```sh
BASE=http://127.0.0.1:4299 BOULDER_WALL=newwall \
  BOULDER_MODEL_CACHE=.cutout-cache/slimsam node tests/colorfirst-batch.mjs
BASE=http://127.0.0.1:4299 BOULDER_MODEL_CACHE=.cutout-cache/slimsam npm run test:cutout-clean
.cutout-cache/venv/bin/python cutout-clean/make_reviews.py
.cutout-cache/venv/bin/python cutout-clean/finalize_report.py
BASE=http://127.0.0.1:4299 OUT=cutout-clean/ui \
  BOULDER_MODEL_CACHE=.cutout-cache/slimsam node tests/cutout-ui.mjs
node tests/cutout-clean-checks.mjs
```

The colour-first runner preserves existing timing entries when running a filtered
wall and only emits blue/black route artifacts for newwall. The supplied baseline
copy makes panel regeneration independent of the external reference folder.

No deploy, push, external share/send, or branch outside this worktree is involved.
