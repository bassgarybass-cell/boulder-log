# New direction from the user: COLOR-FIRST + soft VOLUME from depth + smooth edges

Read first for context: ../boulder-log/out-codex-3/REPORT.md, ../boulder-log/out-codex-4/REPORT.md, ../research/research/REPORT.md, ../strat-B/REPORT.md, ../strat-C/REPORT.md (A/B/C strategy research). Hard planar faceting turned out fragile (shadows, wrong cuts, merged volumes).

The user's idea (please first critique it honestly in PLAN.md, propose improvements, then implement the best version):
1. **Colour has priority.** Colour is the most reliable signal (one colour = one route). First segment holds and volumes of the chosen colour precisely from the photo's pixels/colours.
2. **Then add volume to the colour regions.** Use the best small depth model (e.g. Depth Anything V2 Small — Apple publishes a ~50 MB Core ML; transformers.js/ONNX for web) not to cut hard planar facets but to give each colour region a believable 3D form: soft shading / a few tonal steps derived from depth & normals (bulge, recess, orientation), consistent top-left lighting, flat-illustration style (like the F1 concept: flat colours, clean outlines, but readable volume). Volumes that clearly are planar may still get a few clean faces if confident; otherwise prefer soft form over wrong facets.
3. **Two-way confirmation for accuracy.** A hold/volume is accepted when colour AND depth agree (colour region that protrudes from the wall plane). Paint stripes, shadows, signs, text, tape have colour but no relief -> reject. Use depth also to recover holds the colour mask misses (e.g. shaded parts) and to split touching same-colour volumes (depth discontinuity / separate bumps).
4. **Smooth edges, no jaggies.** Sub-pixel contours, spline/Bezier fitting for curved outlines, straight-line snapping for straight edges, vector output.
5. Non-route support volumes under route holds: draw their outline/form too (user requirement), wall structure lines kept minimal.

Scope: the user mostly shoots FRONT-ON photos. Use ONLY frontal test images: tests/fixtures/yellow-real.png (perspective-corrected), wall-red-blue.jpg, wc-render-1.png .. wc-render-4.png (crop phone UI). Do NOT use wall-banana.jpg (angled/side view). Run every route colour on these.

Constraints: must ultimately run on a phone (native app later; web PWA now) — keep it simple, small models only (<~100 MB total), target < 1.5 s. Licences must allow commercial use. Start/top holds never auto-detected.

Deliver in colorfirst/: PLAN.md (your critique + design), a working implementation in this worktree (app pipeline, behind a render-style toggle so the old style stays), share cards (charcoal 9x16) for every frontal image x colour, side-by-side vs round 4 output for the same routes, an overview contact sheet colorfirst/overview.png, timings, and REPORT.md with an honest per-route assessment (better / same / worse than round 4, and why). Run existing tests (don't break them). Commit locally on branch color-first; never touch ../boulder-log; don't deploy.

## COMBINE the proven good parts (user's explicit direction)
Many earlier results already work well. Build the final pipeline by COMBINING the best proven components instead of starting from scratch:
- Round 1–4 (branch main, commit 35065fa): colour detection/palette, SlimSAM selection, hold segmentation (12/12 yellow holds), volume instance separation, knob detection, round-4 shadow-robust vertex-connected facets (grey support 5 faces), share card / SVG renderer, original-angle view, tests.
- Strategy C: DeepLSD structure lines (9/10 true edges on the grey support, no shadow lines; MIT, ~17 MB Core ML) for wall fold lines and volume edges.
- Strategy A/B: Depth Anything V2 Small (~50 MB Core ML, Apache) for depth: curved vs planar, wall vs floor, relief for two-way confirmation and soft volume shading; DA2-Small prototype already kept curved teal shells curved.
- New: colour-first + depth-derived soft volume + smooth vector edges (above).
Decide per element which component wins (e.g. confident planar facets from round 4 where they validate, soft depth shading elsewhere; DeepLSD lines confirmed by depth discontinuities for structure). Document the decisions in PLAN.md and show in REPORT.md which component produced each part.
