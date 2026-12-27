from pathlib import Path
from collections import Counter
import json,statistics,platform,subprocess
ROOT=Path(__file__).resolve().parent.parent;OUT=ROOT/'redraw'
rows=json.loads((ROOT/'colorfirst/review.json').read_text())['routes']
verdicts=[
('better','same','Two pocket volumes retain straight fitted rims; the grey carrier has five shared-apex faces. Four mounted grips now have independent real local masks. Cleaner than the cutout, but the worn pale right-rim feature is still absent.'),
('same','better','Paper restores the dark clipped green selections. The tiny right-hand hold still lacks its grey carrier, and the pale left false selection remains; round-4 inventory is not improved.'),
('same','worse','The diagonal grip keeps a curved mask silhouette, but the tall clipped body remains too slab-like and loses its photographed curvature. Less faithful than strategy 2.'),
('same','worse','The selected mask redraw is clean, but the photographed crescent recess is filled. Similar simplification to round 4; strategy 2 preserves the scoop more faithfully.'),
('worse','same','The left carrier is cleanly faceted, but the right neutral body selected in round 4 is absent. Different neutral ownership prevents a net gain; this is not a confirmed grey climbing route.'),
('worse','same','Recovered dark carriers are visible on paper, but a conspicuous false pink patch occupies part of a carrier and several tiny pink selections are missing. Readability trades against ownership errors.'),
('better','same','Clipped green forms follow the actual mask curvature more closely than the angular baseline. The vector version is cleaner, while the photograph preserves subtle scoops and shading.'),
('better','same','Rounded blue outlines and separate lobes replace several planar approximations. Red supporting material becomes neutral grey by the round-4 convention. Some touching holds remain combined and the large blue bodies are over-smoothed.'),
('same','better','Paper makes the retained dark objects legible. Neutral wall/shadow fragments still survive and some facets are simplified, so there is no clear improvement over the round-4 inventory.'),
('same','worse','The central concave gap is preserved rather than filled by one giant wedge, but real fold structure becomes overly smooth or flat. Strategy 2 retains substantially more physical depth.'),
('better','same','The clipped shell has a smooth curved rim rather than a flat faceted slab. Silhouette-derived broad shading avoids reproducing photograph lighting, but is less faithful to the actual shell surface.'),
('better','same','Actual cup and round-hold silhouettes improve on the upper angular approximation, and supporting wedges are retained. The lower touching cluster still has an artificial seam; photographic recesses remain more descriptive.'),
('worse','worse','Several straight rims and one apex are recovered, but upper wedges acquire false inset-pocket interpretations and the lower wedge remains rounded. Both references describe these planes better.'),
('same','same','The large pink object and two dark supporting bodies remain readable. The tiny pink inventory is incomplete; clearer neutral supports do not establish a net fidelity improvement.'),
('better','better','Curved black bodies replace false planar facets and remain clear on paper. Chalk is removed from the flat tones. Some touching bodies still share one contour.'),
('better','same','The middle narrow carrier and broad lower support are present, anchoring previously floating green holds. Their irregular/compound masks do not yet yield reliable face topology, and the tiny horizontal carrier remains incomplete.'),
('worse','worse','Only one dark/wood-faced body survives this ambiguous palette entry; the other earlier body is assigned grey. Paper helps contrast but cannot compensate for changed ownership.'),
('same','better','Middle and broad lower neutral supports are included with clean vector boundaries. Coverage improves over strategy 2, but rounded fragments and uncertain lower-face topology offset the gain over round 4.'),
('worse','worse','The upper carrier and smoother long shell are retained, but the large recessed rings read as generic raised disks. A small attached tape fragment persists, and the tiny red object on the orange stripe is unresolved.'),
]
review=[dict(wall=r['wall'],color=r['color'],vsRound4=v[0],vsStrategy2=v[1],reason=v[2]) for r,v in zip(rows,verdicts)]
(OUT/'review.json').write_text(json.dumps({'method':'subjective visual development-set audit; fidelity, inclusion, cleanliness and requested flat-vector form; speed excluded','routes':review},indent=2))
summary=lambda key:', '.join(f'{Counter(r[key] for r in review)[v]} {v}' for v in ['better','same','worse'])
timing=[]
for wall in dict.fromkeys(r['wall'] for r in rows):
 d=json.loads((OUT/wall/'detection.json').read_text());rs=[json.loads((OUT/wall/r['color']/'audit.json').read_text()) for r in rows if r['wall']==wall]
 timing.append(dict(wall=wall,firstRouteMs=rs[0]['timing']['firstRouteMs'],embeddingMs=d['timing']['embeddingMs'],amgMs=d['timing']['amgMs'],detailMs=d['detailMs'],detailCrops=d['detailCrops'],detailPrompts=d['detailPrompts'],gridPrompts=d['amg']['gridPrompts'],colourPrompts=d['amg']['extraPrompts'],supportPrompts=d['amg'].get('supportPrompts',0),cacheHit=d['cacheHit'],cacheMs=d['cacheMs'],routeGeometryMs=[r['timing']['geometryMs'] for r in rs],colours=[r['color'] for r in rows if r['wall']==wall]))
(OUT/'timings.json').write_text(json.dumps({'environment':{'os':platform.platform(),'node':subprocess.check_output(['node','--version'],text=True).strip()},'scope':'warm model files, one serial observation per photo, original model inference, no downloads/DB/thumb/SVG export in firstRouteMs; colour switch is cached geometry only','photos':timing},indent=2))
first=[t['firstRouteMs']/1000 for t in timing];switch=[x/1000 for t in timing for x in t['routeGeometryMs']]
report='''# Redraw: strategy 2 masks with round 4 vector rendering

2026-10-21 · branch `redraw` · local implementation and evaluation only.

## Result

The app now has **立体重绘**, the default for new colour-selected routes. It detects objects with strategy 2's SlimSAM/colour hierarchy and redraws them as SVG paths in the round-4 palette. No source-photo pixels are embedded in any of the 19 redraw cards. 原角度 and 正面, local share export and explicit user-authored start/top markers remain available.

The requested implementation, tests and comparison set are delivered. **The absolute visual requirements are not met on every route.** The yellow demonstration is substantially stronger: two inset volumes, the grey support's five faces, and four separately segmented mounted grips. Complex red/purple folds, curved recesses, neutral ownership and small missed objects remain failures. In particular, removing arbitrary shadow-driven plane splitting does not guarantee correct topology: the pocket model can still accept a wrong structure.

[Open review gallery](index.html) · [All 19 cards](overview.png) · [Yellow volume close-up](yellow-volumes-closeup.png) · [Plan written before code](PLAN.md).

## Implementation

- Strategy 2 still supplies automatic masks, Lab ownership, containment and explicitly labelled colour fallbacks. From the merged run, this branch ports the **8×8 grid**, shared preparation/embedding reuse, adaptive support probes, and bounded large-neutral-support gates. The WC3 middle and lower support regions are recovered. The merge's material-purity ranking, native edge tightening and harmonic occlusion fill are not used.
- Actual mask boundaries become clean paths. Supported planar rims use round 4's **total-least-squares fits** with an area-agreement gate; organic masks use scale-aware closed-curve smoothing, resampling and simplification. Nested whole-object/face alternatives and overlapping small-hold unions are suppressed. No hand-traced coordinates or route-name conditions enter production code.
- Planar objects reuse round 4's inset-hexagon pocket, shadow-robust vertex-connected apex and trimmed-mean face tone logic. Known child masks are excluded from fitting. The old broad photometric plane splitter and arbitrary diagonal fallback are disabled in redraw. Unsupported topology stays flat; clipped multi-edge bodies without fold evidence use a curved silhouette fallback. This trades missing depth for fewer invented planes, but some accepted pockets are still wrong.
- Four small grips on the two yellow volumes are **local SlimSAM masks**, not the old circular approximations. Round 4's circular voting supplies prompt locations only. Each proposed volume is cropped automatically; existing small child masks supply additional prompts. Actual local masks must pass IoU/stability and bounded-area/location gates. Four accepted yellow grip contours, scores and parent IDs are recorded in `yellow-real/detection.json`. Two crops add about two seconds on this photo. No new model is loaded.
- Small holds retain their real smoothed silhouette and round-4 broad measured tone bands/bolt evidence. When measured form is weak, inset copies of that silhouette supply a top-left lit crown and shaded side. Larger uncertain curved bodies use those conservative silhouette bands directly. A small down-right silhouette contact shadow places holds above their parent. There is no general intrinsic-lighting decomposition: remaining hard-shadow contamination in measured tones cannot be ruled out.
- SVG rendering preserves round-4 colour ramps and F1 typography. Original-angle mode retains filled supports. The rectangular photograph frame is omitted. The merge's dark-pixel readability rule selects paper, including coloured routes on dark carriers; a manual background choice still takes precedence. Saved selections are matched by polygon overlap, so one selected colour blob spanning two volumes retains both child instances and their mounted grips. The redraw cache is isolated from round 4/cutouts, and automatic background changes propagate to share previews.

## Comparison protocol

Exactly the existing 19 palette entries over the six frontal photos. No angled/side fixtures were run. Corrected source hashes are in [inputs.json](inputs.json). Round-4 card panels are the saved controlled `35065fa` baseline, checked by the existing 19-route regression; strategy-2 panels are the unchanged `fb28e3a` artifacts already in this worktree. Other worktrees were read only.

Each route has a **4320×2000** original | round 4 | strategy 2 | redraw `comparison.png`, plus a **4000×1330** full-photo `inventory.png`, vector card, raw-coordinate SVG/PNG, both viewing modes and JSON. Original-angle round-4 panels preserve its existing outline-only context convention; compare the card panels for its filled frontal support treatment. The **4800×1180** yellow close-up uses the union of automatically selected large yellow masks, with the crop recorded in [yellow-volumes-crop.json](yellow-volumes-crop.json).

Verdicts below are subjective development-set judgements, not ground-truth segmentation accuracy or independent user approval. They balance shape/inventory fidelity, clear boundaries and the requested flat-vector appearance. Speed is excluded. “Same” means the tradeoff is inconclusive. Several clipped/neutral palette entries are not confirmed physical climbing routes.

'''
report+=f'## Per-route visual review\n\nVersus round 4: **{summary("vsRound4")}**. Versus strategy 2: **{summary("vsStrategy2")}**.\n\n'
report+='| Photo / colour | vs round 4 | vs strategy 2 | Evidence / remaining defect |\n|---|---|---|---|\n'
for r in review:report+=f'| [{r["wall"]} / {r["color"]}]({r["wall"]}/{r["color"]}/comparison.png) | {r["vsRound4"]} | {r["vsStrategy2"]} | {r["reason"]} |\n'
report+='''
## Timings

Final frozen production harness, Chrome, Apple M5 Pro, WASM/q8 with verified cached model files. Each photo ran serially; these are single observations under shared-machine load, not benchmark medians. The first photo includes model/runtime initialization. “First route” includes photo decode, colour detection, full-photo embedding, AMG/support probes, local detail inference and geometry. Downloads, IndexedDB writes, thumbnail creation, SVG rasterization and evidence composition are excluded. “Cached colour” below measures geometry/shading reconstruction only; it is not an end-to-end phone UI latency claim.

| Photo | Grid + colour + support prompts | Embed/init s | AMG s | Local detail s | First route s | Cached colour geometry ms, min–max |
|---|---:|---:|---:|---:|---:|---:|
'''
for t in timing:report+=f'| {t["wall"]} | {t["gridPrompts"]} + {t["colourPrompts"]} + {t["supportPrompts"]} | {t["embeddingMs"]/1000:.2f} | {t["amgMs"]/1000:.2f} | {t["detailMs"]/1000:.2f} | {t["firstRouteMs"]/1000:.2f} | {min(t["routeGeometryMs"]):.1f}–{max(t["routeGeometryMs"]):.1f} |\n'
report+=f'\nFirst route **{min(first):.2f}–{max(first):.2f} s**, median **{statistics.median(first):.2f} s**; cached geometry **{min(switch)*1000:.1f}–{max(switch)*1000:.1f} ms**. All six preparation identity checks passed. Re-requesting a prepared photo took **{min(t["cacheMs"] for t in timing):.2f}–{max(t["cacheMs"] for t in timing):.2f} ms**, including the photo-byte cache lookup. Local detail proposals are cached across colours. The additional wall-red-blue detail crop produced no accepted small grip; its cost is included, not hidden. Full data: [timings.json](timings.json).\n'
report+='''
Phone inference, peak memory, thermal behaviour and native acceleration were **not measured**. No phone latency promise is made. Geometry currently executes on the main thread after worker-based detection/inference; the slowest desktop geometry pass is a reason to move this stage into a worker before mobile release.

## Model size and licences

Only the existing **Xenova SlimSAM-77-uniform q8** is used: encoder **8,882,165 B** plus prompt/mask decoder **4,903,810 B** = **13,785,975 B (13.786 MB decimal)**. Additional model weights: **0 B**. Configuration files add 845 B. Every file was rechecked against the pinned revision and SHA-256 in [models.json](models.json). The [ONNX model card](https://huggingface.co/Xenova/slimsam-77-uniform/blob/main/README.md) declares Apache-2.0, verified during this run. Existing Transformers.js/ONNX Runtime dependencies remain Apache-2.0/MIT; no runtime package was added, and no model was trained.

No depth/normal/line model, image-generation model, PyMatting or raster occlusion fill is invoked by redraw. Old optional colour-first/cutout code remains accessible in its own styles. Model size excludes runtime WASM, image/embedding caches and the app bundle; existing optional assets under `public/models` can still be copied by a local build, so 13.786 MB is the active redraw weight footprint, not the whole distribution size. Pillow is used only for local comparison-panel composition.

## Verification

- `npm test`: **45/45 passed**, including contour fidelity, non-circular small-hold silhouettes, translation/light consistency, saved selections spanning multiple volumes, no raster/frame/auto-role output and a shadow-only planar negative control. Existing five-face and pixel/compression regressions also pass.
- `npm run typecheck`: passed. `npm run build`: passed. `npm run lint`: passed with existing repository warnings. `git diff --check`: passed.
- Original-style regression: **19/19** outputs match actual `35065fa` geometry on identical saved pixels/selections. [Control results](../colorfirst/regression.json).
- Final artifact checks: **19/19**, no `<image>` embedding, valid finite SVG paths, no automatic start/top labels, no rectangular photograph frame and 64 base grid prompts. The yellow carrier has five triangles sharing one apex, within 12 px of the controlled round-4 junction; four independent local masks are drawn on two yellow parents. [Checks](checks.json).
- Frozen-build UI: the actual saved yellow route retains two pocket volumes, four local-mask grips and five support faces; original-angle/front reuse of the same vector contours, 9:16 local export, round-4/redraw cache switching, no page errors. [UI checks](ui/checks.json). These are local exports; nothing was sent or published.

## Open problems

This is a tested experiment, not a production-quality claim. Four yellow grips are recovered, but the pale worn feature on the right volume rim is not. A small object without an independent proposal can still disappear. Some SAM masks combine touching bodies; containment does not prove mounting. Purple false pockets, uncertain red folds, the WC4 lost circular recesses and the false pink carrier patch are concrete failed visual cases. Neutral ownership remains ambiguous. Conservative curve fitting removes staircase noise but can round real corners; perfect absence of contour wobble is not established. A hard shadow can still pass the pocket/ridge evidence test or affect sampled small-hold tones. Only unsupported broad planar splitting has been eliminated categorically.

The next useful acceptance work is held-out, labelled wall images and measured native-phone latency, plus stronger fold/recess evidence. No per-photo tracing, names, coordinates or hand-authored route geometry were used to improve this development set.

## Reproduce locally

```sh
npm test
npm run typecheck
npm run build
./node_modules/.bin/vite build --config tests/vite.redraw.config.ts
./node_modules/.bin/vite preview --config tests/vite.redraw.config.ts --host 127.0.0.1 --port 4302 --strictPort
# In another terminal, with the already verified local SlimSAM cache:
BASE=http://127.0.0.1:4302 BOULDER_MODEL_CACHE=.cutout-cache/slimsam npm run test:redraw
BASE=http://127.0.0.1:4302 BOULDER_MODEL_CACHE=.cutout-cache/slimsam node tests/redraw-ui.mjs
.cutout-cache/venv/bin/python redraw/make_comparisons.py
node tests/redraw-checks.mjs
.cutout-cache/venv/bin/python redraw/finalize_report.py
```

`tests/cutout-models.mjs` can populate/verify the existing model cache. The comparison Python environment needs Pillow. No push, deployment or Vercel action is part of this workflow.
'''
(OUT/'REPORT.md').write_text(report)
print(summary('vsRound4'),';',summary('vsStrategy2'))
