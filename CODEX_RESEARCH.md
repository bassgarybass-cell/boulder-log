# Research round (parallel to the main rounds): best algorithm for wall structure + volume facets

Context: bouldering route app (Vite/React/TS PWA, runs on phones in the browser). User photographs a wall; we pick a hold colour and draw a clean flat-geometric route card. Current approach (src/lib/geo/volumes.ts, see ../boulder-log/out-codex/REPORT.md) is hand-written heuristics: assume a shape model, fit to luminance edges. It is fooled by cast shadows (see ref/grey-support-user-annotation.jpg: user's red lines = the TRUE 5 faces of the grey support; our result split along a shadow) and can't handle curved volumes well.

The user's proposed principle (adopt it): **first reconstruct the wall/volume STRUCTURE (planes, fold lines, volume faces, using shading AND crease lines), then place holds on that structure.** The user also wants the wall itself (angled panels, folds, floor line, volume silhouettes) expressed with a few clean lines in the photo's perspective.

Your job: find the best-suited state-of-the-art methods, actually test them on our images, and recommend + prototype a pipeline. Do real research (web, GitHub, papers, Hugging Face). Candidates to evaluate at least (add better ones you find):
- Monocular depth / surface normals: Depth Anything V2 (small; has ONNX/transformers.js), DSINE, Metric3D v2, Marigold normals, StableNormal, Omnidata. Normals -> plane segmentation (normal clustering + RANSAC planes) should be shadow-invariant.
- Plane segmentation: PlaneRCNN, PlaneRecTR, PlaneTR etc.
- Line / wireframe: LSD, ELSED, DeepLSD, HAWP / HAWPv3, L-CNN, LETR, SOLD2; vanishing-point estimation.
- Shadow/intrinsic decomposition: intrinsic image decomposition (e.g. Careaga & Aksoy "intrinsic" models), shadow detection/removal.
- Segmentation: SAM2 / EfficientSAM / MobileSAM vs our SlimSAM; open-vocab segmentation for holds/volumes.
- Anything else promising (e.g. single-image 3D like VGGT / DUSt3R / MoGe for geometry; edge-aware super-pixels).

For each serious candidate: run it (Python venv OK, CPU/MPS on this Mac) on tests/fixtures (yellow-real, wall-banana, wall-red-blue, wc-render-1..4) and produce visual outputs; judge quality on (a) the grey support's 5 faces vs ref annotation, (b) yellow hex volumes, (c) curved teal half-spheres, (d) wall panel folds / floor line in wall-banana, wall-red-blue and wc renders. Also judge deployability: model size, licence (must allow commercial use), can it run in a phone browser (ONNX / transformers.js / WebGPU) and how fast, or would it need a server (note cost).

Deliver in research/:
- REPORT.md: comparison table (method, quality per test, size, licence, browser-feasible?, latency), clear recommendation of the best pipeline (structure first, holds second), with an implementation plan for the app, honest risks.
- contact sheets: research/sheet-<image>.png showing input + each method's normals/depth/planes/lines side by side.
- A working prototype of the recommended pipeline (script or TS in this worktree) producing the grey-support faces and wall structure lines for all test images: research/proto/<image>-structure.png (lines over photo) and research/proto/<image>-faces.png.
Work only in this worktree (branch `research`); commit locally; don't touch ../boulder-log; don't deploy.


## HARD CONSTRAINT added by the user (read this even if you already started)
The final solution must run on a phone (in the browser) and should be as SIMPLE as possible: prefer pure classical algorithms or a very small model (single-digit to ~25 MB, fast on a mid-range phone). Large models (MoGe, Metric3D, Marigold, StableNormal, SAM2-large, diffusion-based) are only allowed as quality reference / upper bound, never as the recommended pipeline. In REPORT.md rank options by (quality on our tests) x (simplicity/phone-feasibility), and state the simplest pipeline that gets the grey support 5 faces and the wall fold lines right.


## UPDATE to the hard constraint (supersedes "phone browser")
The product will eventually become a NATIVE mobile app (iOS/Android), not only a browser PWA. So on-device models via Core ML / ANE, TFLite/NNAPI, ONNX Runtime Mobile are acceptable. Small models up to roughly 50–100 MB that run in < ~1–2 s on a recent phone are fine. Still prefer the simplest pipeline that gets the results right; large/diffusion models remain reference only. In REPORT.md, note for each option: native-app feasibility (Core ML/TFLite conversion available?), size, expected on-device latency.
