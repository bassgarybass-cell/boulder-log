# CODEX_CUTOUT_CLEAN — clean photographic route cutouts (cutout-only, no redraw)

Branch `cutout-clean`, based on strategy 2 (`cutout-seg`, commit fb28e3a). Work only in this worktree
(`~/boulder-codex/cutout-clean`). Commit on branch `cutout-clean`. **Never deploy, never push.**
The product stays **cutout-only**: the route is shown as real photo cutouts of its holds/volumes. Do not add or
improve any redraw path.

## Goals

1. **Colour bleed / fringing at cutout edges.** Edge pixels currently carry wall colour (light grey/beige, dark
   panel) and the colour of neighbouring holds. After the fix, edge pixels must take the hold's own colour with a
   smooth, anti-aliased alpha — no grey/white halo, no dark rim, no neighbour-coloured fringe, no jaggies.
2. **False inclusions.** Only real holds/volumes of the chosen colour may be cut out. Known failures:
   - sky-blue gym **windows** taken as the blue route's volume (newwall/blue);
   - the **dark grey wall panel** (top-left of newwall) taken as a black volume (newwall/black);
   - **neighbouring red holds** pulled into a black hold's cutout (newwall/black, top-right black hold);
   - check the 19 existing routes for the same kinds of errors (wall-red-blue is the busiest).
3. **newwall issues** (new real frontal photo, `tests/fixtures/newwall.jpg`, expected routes `blue` and `black`):
   - big **shiny black dual-texture bowls** are labelled "grey" by the segmentation because of reflections
     (top-centre bowl, bowl on the upper grey volume) → they must join the black route; the colour-first stage
     already says black for them;
   - **small black holds** (small black / dual-texture holds scattered on the wall) are missed → find them;
   - the blue route's **real grey volume** (lower central grey faceted volume with blue holds on/next to it) is
     dropped (the windows took its place) → include it as the route's volume.

## Constraints (hard)

- Fully automatic. **No per-photo coordinates, no hand tracing, no per-photo tuning.** One set of rules for all
  photos. (The existing yellow-real rectification quad in the evaluation harness is the only exception and stays as is.)
- Start/top holds are **never** auto-detected (all holds keep role `route`).
- Small on-device models only, commercial-OK licences. **Do not use Ultralytics, RMBG, EdgeSAM, BiRefNet.**
  Allowed: SlimSAM (already in use), Light HQ-SAM, guided filter, PyMatting, closed-form or other classic matting
  (implemented in TS/JS for the app is preferred; Python is fine for evaluation tools only).
- No custom model training.
- Smooth anti-aliased edges.
- Output on the **uniform light beige paper background** (the existing light card background, not dark charcoal).
- Keep the code simple: small focused modules, no big frameworks.

## Suggested approaches (use what works; measure)

- **Alpha matting refinement:** build a trimap from the SAM mask (eroded = sure-fg, dilated ring = unknown), solve
  alpha with guided filter / closed-form-style matting, then **foreground colour estimation / decontamination**
  (e.g. the approach of PyMatting `estimate_foreground_ml`, or guided-filter colour estimation) so semi-transparent
  edge pixels are re-coloured from the hold interior, not the wall.
- **Colour consistency** per pixel (inside the unknown band: drop/feather pixels whose colour is far from the
  segment's colour model and close to the local wall model) and per segment (reject a segment whose dominant colour
  does not match the route colour).
- **Wall-region mask:** reject segments outside / above the climbing wall (windows, ceiling, background),
  segments touching the photo border, and huge segments (wall panels). Use depth / floor line / geometry
  evidence that already exists in the pipeline.
- **Volume vs hold rules:** a route volume must be a real volume (size/shape/depth evidence) that the route's
  holds sit on or touch; never a wall panel, window or background region.
- **One hold per segment:** split segments that merge different colours (e.g. black hold + adjacent red holds)
  using the colour clusters inside the segment.
- **Shiny black:** let reflective "grey" segments join black when the colour-first stage labels the blob black
  (specular highlights inside a dark object are part of it).
- **Small dark holds:** a size/contrast rule (small, compact, much darker than the local wall, low chroma) so small
  black holds are found without picking up bolt holes (bolt holes are tiny, round, regularly spaced; reject those).

## Test set

The 19 existing routes (same as strategy 2: `colorfirst/review.json`) **plus newwall blue and black**.
Add newwall to the evaluation harness the same automatic way as the others (fixture
`tests/fixtures/newwall.jpg`, no quad; colour-first run produces `colorfirst/newwall/...`; expected routes
`blue`, `black`). A reference run of the fb28e3a pipeline on newwall (colour-first + cutout outputs, for comparison only) is at
`~/boulder-codex/newwall/out/` (outside the repo, do not modify).
Model caches: `public/models/` and `.cutout-cache/slimsam` are already present (gitignored);
use `BOULDER_MODEL_CACHE=.cutout-cache/slimsam` as before.

## Deliverables

1. Implementation committed on branch `cutout-clean` (no deploy, no push).
2. Per-route review images for all 21 routes in `cutout-clean/<wall>/<color>/`: **original | fb28e3a cutout |
   new cutout**, plus **edge crops** (2–3 zoomed crops per route showing the edge band before/after, including the
   worst fringe). An overview image `cutout-clean/overview.png`.
3. `cutout-clean/REPORT.md`: what changed and why; per-route self-evaluation **better / same / worse vs strategy 2
   (fb28e3a)** with one-line reasons; explicit list of remaining false inclusions and misses (honest); timings;
   licences of anything new.
4. `cutout-clean/review.json` with the per-route verdicts and counts (selected / rejected and why).
5. Tests passing: `npm test` and `npm run typecheck` (add tests for the new rules: matting/decontamination,
   wall-region rejection, colour split, shiny-black merge, small dark holds).
