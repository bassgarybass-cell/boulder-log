# Strategy B execution log

- Scope: this worktree only; no deployment or changes to `../boulder-log`.
- Read the strategy, production volume heuristic, prior QA report and supplied annotation.
- Research started 2026-10-20, Australia/Sydney. Live upstream includes MoGe-3
  (August 2026), not only the models listed as examples in the strategy.
- Local machine: Apple silicon, macOS 26.6.1, 48 GiB unified memory.
- Creating a local Python 3.11 virtual environment; Python, caches, sources,
  weights and artifacts are all under this worktree.
- Planned evidence: direct normals and point maps, relative-depth baseline,
  plane segmentation/intersections, curved-surface fitting, mask refinement,
  shadow perturbation, all seven inputs, per-image visual inspection.
- The five-face annotation is evaluation evidence only. It is not a runtime
  reconstruction template. Screenshot crops may be explicitly specified and
  will be recorded.

## Completed, 2026-10-21

- Reread the appended constraints: native mobile supersedes browser-only;
  approximately 50–100 MB is allowed, large/diffusion models remain reference only.
- Executed all seven images through MoGe-2 Small and Large, Depth Anything V2
  Small, Depth Anything 3 Small, and SAM 2.1 Tiny. SAM thresholds were swept
  from strict to higher recall; final recall settings apply to all seven.
- Tested a zero-weight bilateral/LSD/chromatic-components baseline.
- Implemented generic normal-region proposals, RANSAC/TLS planes, joint plane
  offset fitting, projected intersections, local quadrics and rendering.
- Tested six synthetic-shadow reruns (two model sizes × three images).
  Predictions change with illumination; physical invariance does not guarantee
  network invariance.
- Tested 10000-token Small on yellow-real and wall-banana. The grey support
  still disappears. The normal-region tolerance was tuned using these examples;
  this is development data, not a held-out benchmark.
- Downloaded and SHA-verified Apple's 49.819 MB DA2 FP16 Core ML package and ran
  it on all seven images with normal/depth output and timing evidence.
- Exported MoGe Small to a 71.645 MB FP16 Core ML package, iOS 17 target.
  Initial conversion failed on NumPy scalar casts, dynamic bicubic positional
  embeddings, and UV meshgrids. Fixed the scalar compatibility in-process and
  baked the fixed-resolution constants. No vendor source was edited.
  Static FP32 rewrite error was 0.0; real-image FP16 normal mean deviation
  versus PyTorch was 0.020–0.102 degrees. All seven ran on local Core ML.
- Ran the compact model's geometry at 512 pixels and the comparison methods
  at 1024 pixels, preserving source dimensions in output PNGs.
- Inspected every pipeline comparison sheet and critical close-ups. Found the
  screenshot counter false positive, added automatic UI exclusion, rerendered,
  and inspected the corrected image. Large reference still fails the shallow
  grey render and its grey-support junction remains imperfect.
- Marigold download was abandoned after the native constraint review.
  Marigold, StableNormal, DSINE, Metric3D, MoGe-3 and Hyden are research-only.
  No image or timing is attributed to an unexecuted model.
- Four numerical geometry tests passed. All 126 required output PNGs were
  decoded/verified against input dimensions, all geometry JSON numbers finite.
- Saved exact environment, source commits, checkpoint metadata, output hashes,
  measured stage timings, report and one-command experiment runner.
- No deployment, account actions, messages to others or edits to the production
  application. Inherited `node_modules` symlink was not used.
