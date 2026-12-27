# Automatic volume reconstruction

Completed locally on 2026-10-20. No deployment was performed.

The yellow flow now renders **two separate six-sided volumes, each with 13 flat faces including the inset bevel and floor**, four yellow surface holds, and a grey support with four broad planes and two separate yellow holds. All geometry comes from the selected masks and photo pixels. The app does not load the reference images, the concept scripts, or hand-traced geometry.

## Visual results

- [F1 reference versus automatic output](compare-F1-vs-automatic.png)
- [Volume details: F1 / supplied app baseline / automatic result](compare-volume-details.png)
- [Baseline run versus final run](compare-before-after.png)
- [Automatically fitted faces over the photo](QA-automatic-over-photo.png)
- Charcoal: [9:16](share-yellow-charcoal-9x16.png), [4:5](share-yellow-charcoal-4x5.png)
- Paper: [9:16](share-yellow-paper-9x16.png), [4:5](share-yellow-paper-4x5.png)

![Volume comparison](compare-volume-details.png)

The supplied baseline has a merged yellow blob. The fresh baseline run also exposed a second failure: SlimSAM sometimes replaced the merged selection with only the left volume. Both the supplied comparison and the independently captured baseline are preserved; they are not presented as the same run.

The final charcoal and paper cards, the comparison crops, and the photo overlay were visually inspected. The result preserves the small-hold style and substantially improves the volume structure. It is an automatic approximation, not an exact reproduction of the manually traced concept.

## Algorithm

1. **Preserve selected volume coverage.** During refinement, a volume SAM mask must retain at least 85% of the selected area and width. A point prompt selecting only one adjacent volume no longer drops the other. Ordinary hold refinement keeps its original thresholds.
2. **Bounded crop and instance separation.** Work in crops capped at 420 pixels on their longest side. Estimate the dominant chroma direction, expand the selected mask slightly, and recover the material boundary from the photograph. Connected components handle separated objects. Opposing convexity defects split narrow joins only when both resulting shapes are substantial and sufficiently convex.
3. **Straight outlines.** Simplify the convex boundary, eliminate short mask bevels by intersecting adjacent lines, and refit long boundary runs with total least squares. This preserves the photo's projected directions without imposing an axis-aligned or regular hexagon.
4. **Inset geometry.** For suitable six- to eight-sided shapes, search inset scale and translation, then refine individual corners from three distinct starting fits. The objective combines sustained edge contrast, thin-ridge evidence, alignment with the outline, and within-face luminance consistency. Each boundary contribution is capped so a single bright seam cannot dominate the whole fit. A second supported inner boundary supplies a narrow bevel.
5. **Measured flat tones.** Each face receives one trimmed-mean luminance tone from the existing route ramp. The floor is kept below the highlight tone when necessary to retain visible depth. Faces share vertices and tile the outline. There are no per-pixel tonal patches on volumes.
6. **Other volumes and fallback.** Grey/non-inset supports use a bounded variance-reducing straight-line partition, with at most four convex planes. Weak, nearly uniform evidence gets two broad tones and no invented pocket.
7. **Mounted holds.** Gradient-directed circle voting plus angular coverage, radius limits, nonmaximum suppression and material checks locate small screw-on holds. These circles are excluded from facet fitting and rendered through the existing hold renderer. Selected mounted masks are cleaned of tape and split into separate components/lobes when supported by the photo.
8. **Consistent inputs and caching.** Save-time rendering now decodes the persisted photo, matching edits and cache rebuilds instead of switching between an uncompressed canvas and JPEG. Geometry cache version is 4. The replay harness uses the same software-canvas readback.

The implementation is plain TypeScript in the existing worker. No OpenCV, additional inference pass, runtime network dependency, or new package was added. Shared raster helpers were moved without changing their small-hold calculations.

The fitter reuses unchanged edge measurements and classifies sampled pixels with inset half-planes/radial seams. This reduced work without changing the reconstructed geometry in the replay comparison.

## Validation and timings

All final runs passed:

| Check | Result |
| --- | --- |
| `npm run build` | Passed |
| `npx tsx --test tests/geo/volumes.test.ts` | 9/9 passed |
| `OUT=out-codex/after node tests/e2e-yellow.mjs` | 13/13 checks passed, no console errors |
| `OUT=out-codex/v2 node tests/e2e-v2.mjs` | 11/11 checks passed, no console errors |
| Stored-photo replay | Reproduced saved shapes exactly |
| `npm run lint` | Passed with existing repository warnings |
| `git diff --check` | Passed |

Geometry tests cover yellow, blue, red and neutral-grey frusta; rotation; merged masks; flat/noisy materials; grey supporting planes; tape between mounted holds; invalid input; and face-area conservation. The yellow E2E now explicitly checks two six-sided instances, both inset bevels, four recovered surface holds, two separate support holds, and a bounded support partition. Both E2E scripts now return a failing exit code when an assertion fails.

Measurements are from local Chrome on macOS, on the real 1165 × 1490 corrected photograph. The test uses the main-thread equivalent at 4× CPU throttling because CDP throttling does not slow workers.

| Measurement | Baseline | Final |
| --- | ---: | ---: |
| First geometry worker computation | 114 ms | 237 ms |
| First worker round trip | 121 ms | 245 ms |
| Warm geometry worker computation | 88 ms | 172 ms |
| Main-thread geometry computation | 120 ms | 227 ms |
| Geometry computation, 4× CPU throttle | 446 ms | 771 ms |
| Decode + pixel readback + computation, 4× | 472 ms | 795 ms |

The worker and the throttled computation meet the sub-second target in this proxy test. This is not a measurement on a physical mid-range phone.

The complete first save-to-detail interaction was **1,831 ms**, and first share-preview availability was **1,303 ms**. The first SVG/PNG share-render measurement was 1,040 ms; subsequent geometry card renders were 31–40 ms. These include browser rasterization/encoding and other UI work outside the geometry worker. The task does not make the entire cold UI flow sub-second.

Full measurements and checks: [yellow report](after/report-yellow.json), [v2 report](v2/report.json), [baseline report](before/report-yellow.json).

## Remaining limitations

- Weak edges, shadows, chalk and occlusion still make some inferred facet positions approximate, especially the right-hand pocket. The photo overlay shows these differences explicitly.
- Circular surface-hold radii are estimates; the left hold on the right volume is detected smaller than its full photographic silhouette. Non-circular or very low-contrast mounted holds may need a manual selection.
- Narrow joins and separated material components are handled. Broad overlap, heavy occlusion, or several volumes with no distinct boundary can still remain one instance.
- The inset model targets convex six- to eight-sided forms. Other forms receive the broad planar partition rather than an arbitrary reconstructed 3D mesh.
- The test set combines this real yellow route, the existing v2 photos, and synthetic geometry variations. It does not establish accuracy for all gyms, lighting conditions or phone cameras.
- A historic saved selection that already lost a volume cannot recover that missing selection from a cache-version bump alone; the user must reselect/include the volume.

## Changed files

- `src/lib/geo/volumes.ts` — automatic instance, outline, facet, rim and mounted-hold recovery.
- `src/lib/geo/raster.ts` — shared raster/contour helpers extracted from the existing renderer.
- `src/lib/geo/compute.ts` — dispatch volumes to the new fitter and layer recovered holds.
- `src/lib/geo/types.ts` — cache version 4 and reconstruction metadata.
- `src/components/HoldEditor.tsx` — volume-only SAM coverage protection.
- `src/screens/Editor.tsx` — render from the persisted photo for consistent rebuilds.
- `tests/browser.mjs` — portable Chrome/Chromium selection with `CHROME_PATH` override.
- `tests/e2e-yellow.mjs` — capture actual inputs/output and assert volume quality.
- `tests/e2e-v2.mjs` — portable browser selection and meaningful failure exit status.
- `tests/geo/shot.mjs` — portable browser selection.
- `tests/geo/replay.mjs` — deterministic geometry/card replay without SAM or a preview server.
- `tests/geo/volumes.test.ts` — nine geometry regression tests.
- `README.md` — implementation and test/replay documentation.
- `out-codex/` — baseline/final captures, comparison images, test reports and this report.

## Reproduce

```sh
npm run build
npm run preview -- --port 4173
```

With the preview server running, in another terminal:

```sh
npx tsx --test tests/geo/volumes.test.ts
OUT=out-codex/after node tests/e2e-yellow.mjs
OUT=out-codex/v2 node tests/e2e-v2.mjs
```

For geometry-only iteration, without a server or model download:

```sh
node tests/geo/replay.mjs out-codex/after /tmp/boulder-replay
```

System Chrome is used when available; otherwise install Playwright Chromium with `npx playwright install chromium`. The provided `CODEX_TASK.md` was left untouched.
