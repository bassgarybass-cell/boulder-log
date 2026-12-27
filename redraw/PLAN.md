# Strategy 2 finds it, round 4 draws it

Written before implementation, 2026-10-21. Work only in this worktree on `redraw`; commit locally, never push or deploy.

## Pipeline

1. Reuse strategy 2's SlimSAM proposals, colour assignment and containment hierarchy. Port only the merged run's 8×8 grid, cached preparation/embedding, bounded neutral-support acceptance and adaptive support probes. Keep its photographic edge tightening, material-purity ranking and occlusion fill out of this pipeline. Preserve mask provenance and explicit colour fallbacks.
2. Trace each selected mask into its actual connected silhouette. Classify outlines by sustained straight-edge evidence, not size alone. Use round 4's total-least-squares edge fitting for planar shapes; use bounded, simplified closed curves for organic holds and shells. Reject degenerate fits and excessive silhouette drift. Never replace a small hold with a generic disk.
3. Feed the selected volume contours to round 4's existing inset-pocket and vertex-connected apex fit. Exclude mounted hold masks when fitting folds and measuring trimmed-mean face tones. Keep the round 4 colour ramps. Do not use photograph luminance clusters as unsupported extra planar faces; uncertain topology stays a conservative body rather than a shadow-derived tessellation.
4. Draw every independently detected mounted hold over its parent volume. Small holds use their mask silhouette, a silhouette-derived lit crown/shaded side and a small consistent down-right contact shadow. Same-material details missing from full-frame SAM need bounded automatic local proposals with explicit provenance; a circle/ring proposal is a seed only, never the final silhouette. Inspect this separately on yellow-real.
5. Produce SVG paths and flat fills only. Preserve the F1 layout and original-angle / front framing. Suppress the rectangular photo frame, select paper for dark route/support material, retain explicit user-authored start/top roles only. Version/cache the redraw separately from photographic cutouts and round 4.

## Verification and artifacts

- Add meaningful contour and small-hold tests, including non-circular masks, noisy straight edges, curves, light direction, parent layering and shadow-only controls. Run `npm test`, `npm run typecheck`, lint and build.
- Run the actual SlimSAM browser workflow on exactly yellow-real, wall-red-blue and wc-render-1…4 (19 existing palette entries). Verify caching, both modes, no raster image embedding, and unchanged role semantics. Record first-route and colour-switch timings, active model bytes and unmeasured phone limitations.
- Export large original | round 4 | strategy 2 | redraw panels for all 19 routes, all-route overview, SVG/JSON evidence and an automatically derived yellow-volume close-up. Read baselines from the supplied artifacts without modifying other worktrees.
- Visually inspect every panel and the close-up. Report better/same/worse separately against each baseline, including omissions and failed topology. Successful tests are not proof of accurate detection or complete recall.

## Known risks

Full-frame SlimSAM is coarse for mounted grips. Containment is not physical support proof. A hard shadow may resemble a fold; no single-image method guarantees true topology. Clipped routes and ambiguous neutral palette entries remain in the comparison. The five-face yellow-photo grey support and real silhouettes on its yellow volumes are explicit visual checks, not production per-photo rules.
