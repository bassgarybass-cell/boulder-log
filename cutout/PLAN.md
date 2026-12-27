# Merged photographic cutout plan

2026-10-21 · branch `cutout-merge` · base strategy 2 (`fb28e3a`).

## Scope and acceptance

Keep strategy 2's photo-byte cache, one SlimSAM embedding per photo, automatic mask proposals, colour ownership, and containment hierarchy. Read the three strategy reports, RESEARCH.md, and the original/merge briefs before implementation. Only the six frontal fixtures and existing 19 route selections are used. Other worktrees are read-only. No training, generated-image pixels, extra model weights, deployment, push, or inferred start/top roles.

The goal is a useful measured improvement over strategy 2, not a claim of perfect segmentation. This small development set has no ground-truth alpha or hold inventory; verdicts will be visual and subjective. Neutral supports can still be confused with wall panels, colour gates can lose worn material, and smooth underfill estimates hidden colour rather than recovering unseen photograph detail.

## Implementation sequence

1. Keep segment-everything/colour assignment as the main line. Benchmark an 8x8 grid plus colour-seeded coverage prompts, with bounded extra support probes if evidence warrants them. Cache preparation across all colours and avoid repeating the image encoder. Record prompt counts and per-stage measured times.
2. Port strategy 1's scale-independent edge-complexity and material-purity ideas as proposal/refinement quality gates. Replace the unconditional 5% neutral-area cutoff with boundary evidence, frame-contact limits, and containment of chromatic holds. Preserve large connected supports; reject unsupported wall sheets. Any thresholds are global, never fixture-specific.
3. Port strategy 3's separate volume and hold layers, composited in that order. Fill only foreign/removed hold occlusions within supported volume silhouettes using smooth neighbouring volume colour/shading. Keep photographed route holds, including worn material at edges. Preserve actual openings and avoid a black notch. No copied branch merge, box-decoder modification, depth model, or line model is planned.
4. Tighten the guided alpha transition and decontamination band, keep alpha-derived contact shadows, eliminate nonzero full-frame alpha/visible rectangular bounds, and select a light art background automatically for low-luminance material while retaining the F1 charcoal card layout. Move substantial per-pixel cleanup into a worker.
5. Integrate cache versioning, both original-angle/frontal modes, persistence and export. Add focused regression tests for frame alpha, underfill/topology, quality gates, support selection, and adaptive contrast where these expose real failure modes.

Commit this plan first, then commit meaningful implementation and validation steps. Keep bulk intermediate renders in ignored `cutout/validation/`; retain compact comparisons, reports and audit JSON under approximately 50 MB.

## Measurement and deliverables

- Run the real SlimSAM browser batch on exactly the six saved corrected photographs / 19 routes. Record desktop hardware/browser, model/cache state, embedding, grid/probe decoder, assignment, cleanup, and total first-route times. Compare preparation with strategy 2's saved measurements. Repeated colour renders must reuse preparation.
- Inspect all routes and a detected-bounds yellow-volume close-up. Produce four panels: original | round 4 | strategy 2 | merged, plus a 19-route overview. Use the saved strategy 2 images read-only; preserve original photo and round-4 provenance.
- Review better/same/worse separately against round 4 and strategy 2, with a concrete reason and remaining defects for every route. Report counts only after visual inspection.
- Report exact active model bytes and zero added weights; phone latency is only an explicitly stated desktop-multiplier estimate. No measured-phone claim.
- Run `npm test`, typecheck, lint, production build, cutout batch/checks/UI script, colour-first checks and controlled round-4 regression where available. Skip the historical round-3 fixture batch because it includes prohibited angled photos; retain its applicable unit tests via `npm test`.
- Finish REPORT.md, overview.png, 19 comparison.png files, yellow-volumes-closeup.png, reproducible checks/timings JSON, and a final commit on `cutout-merge`.
