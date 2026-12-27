# Strategy 2: segment everything, then assign by colour

Written before implementation, 2026-10-21. Scope: this `cutout-seg` worktree only; no training, deployment or push. Read `CODEX_CUTOUT.md` and `RESEARCH.md` first.

## Honest critique

Photographic cutouts preserve actual hold shape, shading and the small holds mounted on a volume. They also preserve dirt, paint wear and any segmentation mistakes. Colour alone cannot distinguish a grey support from a grey wall, nor a coloured hold from matching tape. SAM is class-agnostic: its masks are proposals, not proof of a hold. Dense automatic mask generation (AMG) can be prohibitively slow on phones, and a single full-photo embedding can miss tiny holds. Containment is evidence for a support, not a physical-depth measurement. Incorrect or unobserved support boundaries must remain an explicit limitation, not invented geometry.

Guided filtering smooths and aligns a boundary but cannot recover a missed object. Foreground estimation becomes ill-conditioned at very low alpha. Conservative colour cleanup must keep real lighting and texture and must not recolour neutral supports. Removing other-colour holds from a shared support may leave holes; filling those holes would invent source pixels and is outside this task. A visually attractive card can still be incomplete: inspect all 19 routes and the yellow-volume close-up separately.

Alternatives: colour-guided per-hold refinement (strategy 1) is cheaper but depends heavily on colour recall; separate support and hold layers (strategy 3) may better recover neutral supports. Light HQ-SAM may improve boundaries at a larger footprint. Neither a new trained model nor a large shipped model is appropriate here.

## Work plan

1. Inventory the current colour ownership, SlimSAM worker, card modes, fixture manifest, cached assets and round-4 render path. Establish the actual baseline and available test commands.
2. Reuse SlimSAM with one cached image embedding per photo. Generate independent grid-point proposals with predicted-IoU and stability filtering; use mask-aware suppression that preserves contained small masks. Add automatic colour-blob prompts for missed small objects. Record prompt counts, provenance and measured stage timing.
3. Assign proposals using robust interior colour statistics and existing route ownership. Build an explicit containment hierarchy and admit neutral/different-colour support segments only when they carry selected-route children. Merge duplicate fragments conservatively. Never infer start/top holds.
4. Add a shared, non-generative raster cleanup path: guided alpha filtering; foreground/background estimation for edge decontamination; mild hue-preserving luminance adjustment; limited chalk push-back only on coloured route objects; matte-derived outline and shadow. Composite source pixels in the existing F1 charcoal layout and preserve original-angle / frontal modes.
5. Compare actual support cutouts with a simple-line structure variant using the same masks and cleanup. Choose honestly from rendered evidence, preserving comparison artifacts.
6. Automatically run exactly the six frontal fixtures / 19 colour-first routes. Produce large `photo | round 4 | cutout` comparisons, `overview.png`, per-route metrics and a large yellow-volume crop. No fixture-specific detection coordinates or thresholds; any diagnostic crop derives from detected geometry.
7. Inspect every route render and the yellow close-up. Report better/same/worse against round 4 with concrete defects, measured desktop timings, model sizes, qualified phone estimates, commercial licences and unresolved problems.
8. Run existing applicable tests plus new meaningful pipeline checks, typecheck, lint and build. Commit code and reviewable artifacts on `cutout-seg`; do not touch other branches or worktrees.

## Sources to verify during implementation

- SlimSAM, Apache-2.0: https://github.com/czg1225/SlimSAM ; existing ONNX conversion: https://huggingface.co/Xenova/slimsam-77-uniform
- SAM AMG reference, Apache-2.0: https://github.com/facebookresearch/segment-anything/blob/main/segment_anything/automatic_mask_generator.py
- Guided image filtering (He et al.): https://people.csail.mit.edu/kaiming/eccv10/index.html ; OpenCV implementation documentation: https://docs.opencv.org/4.x/da/d17/group__ximgproc__filters.html
- Fast multilevel foreground estimation / PyMatting, MIT: https://github.com/pymatting/pymatting ; https://pymatting.github.io/

## Acceptance and evidence boundaries

The pipeline and artifacts must be automatic and reproducible; no hand tracing or per-image parameter tuning. Report pixel-preservation and boundary checks separately from visual judgements. There are no ground-truth masks, so do not claim measured segmentation recall or perfect cutouts. Phone latency is an estimate until run on a device. If quality fails, deliver the tested implementation and clearly label the failed routes rather than claiming production readiness.
