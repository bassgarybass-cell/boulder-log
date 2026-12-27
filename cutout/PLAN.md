# Strategy 3: two photographic layers

Written before implementation, 2026-10-21. Scope: this `cutout-layer` worktree only; six frontal fixtures and the same 19 colour-first routes. No training, deployment, push, or modifications to other worktrees.

## Honest critique

Photographic cutouts preserve actual grip shape, small holds, texture, and depth better than invented polygons. They also preserve chalk, hard shadows, and capture defects. Colour alone cannot distinguish a yellow hold from its yellow supporting volume, or a neutral volume from a similarly lit wall. SAM can confidently select the wall or merge adjacent objects. A guided filter improves a plausible boundary; it cannot recover a missed object or repair incorrect ownership. Foreground colour estimation is underdetermined around thin edges. Aggressive cleanup would erase useful form. False support volumes are especially damaging, so uncertain support candidates must be rejected and reported. These constraints make perfect automatic extraction unlikely on every route.

Repeated crop encodings can dominate phone latency even with SlimSAM. Reuse image embeddings where appropriate, cache deterministic fixture inference, measure cold and warm paths separately, and label phone numbers as estimates. No large reference model becomes a runtime dependency.

Alternatives to compare: keep the previous simple wall/volume lines with photographic holds, versus extract supporting volumes as a separate photo layer. Preserve an honest worse/same/better verdict per route; do not call completeness proven without annotated ground truth.

## Implementation and evidence

1. Inspect existing colour-first ownership, SlimSAM prompts, knob detection, depth/line evidence, round-4 rendering, and the 19-route manifest. Verify commercially usable component sources and licences against primary repositories/papers.
2. Reuse colour-first detections as hold seeds. Refine cropped masks with the existing small SAM model using box/positive/negative prompts, with ownership and colour consistency checks and explicit conservative fallback.
3. Propose supporting volumes outward from holds using existing volume/knob and local colour, shading, line/depth evidence. Merge related hold prompts, segment support surfaces separately, and reject wall-sized/unsupported proposals. Preserve same-colour small holds as an upper layer; neutral supports retain neutral colour. Never infer start/top labels.
4. Add shared automatic cleanup: image-guided matte refinement, foreground/background estimation for spill removal, mild hue-preserving luminance correction, restrained chalk colour restoration only for chromatic holds, alpha-derived outlines and shadows. Separate volume and hold treatment and subtract hold coverage from the support alpha.
5. Integrate the photographic composition into the existing F1 charcoal card and both 原角度 / 正面 modes, using existing perspective transforms and retaining original photo positions. Keep the implementation small and reusable by the app and fixture renderer.
6. Render all 19 routes: original | verified round 4 | cutout. Produce overview, automatic yellow-volume closeup, line-context alternative, machine-readable timings/mask diagnostics, and a report with sources, licences, model sizes, route-by-route visual verdicts, limitations, and mobile estimates.
7. Run relevant existing tests, meaningful regression coverage for layer ownership/matting, TypeScript checks, lint, build, and visual inspection. Fix failures, record remaining quality limits accurately, and commit the finished work on `cutout-layer`.

## Acceptance boundaries

- No fixture-name branches, manual coordinates, traced masks, or image-specific parameters in detection/refinement.
- No synthetic redrawing or generative editing of holds/volumes.
- No destructive dependency reinstall into the shared `node_modules` symlink; document any dependency addition.
- Test routes use yellow-real, wall-red-blue, wc-render-1 through wc-render-4 only.
- Compare against the actual round-4 pipeline/assets, not a relabelled colour-first output.
- Report measured timings and actual inspected quality; unresolved missing/false holds remain explicit limitations.
