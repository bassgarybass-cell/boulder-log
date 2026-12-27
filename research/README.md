# Reproducing this research

Start with [REPORT.md](REPORT.md), then [SURVEY.md](SURVEY.md) for the source and licence screening. This is a research prototype, not a finished mobile implementation.

## Existing environment

From this worktree's root:

```sh
research/.venv/bin/python research/scripts/reproduce.py
```

This runs the compact candidate on all seven fixtures plus the disclosed yellow-volume detail crop. It writes `proto/<name>-structure.png`, `proto/<name>-faces.png`, JSON proposal graphs, the annotation-assisted grey example, metrics and contact sheets. It also checks the synthetic invariants. Existing reference outputs remain visible in the sheets.

```sh
research/.venv/bin/python research/scripts/reproduce.py --references
```

This additionally obtains the pinned upstream source and runs MoGe Small/Large, Metric3D Small, Marigold Normals, DeepLSD, SOLD², ELSED, SAM2 Tiny, EfficientSAM and MobileSAM, followed by the reference prototypes and synthetic-shadow experiment. It downloads several GB on a fresh checkout. All caches, vendor code and weights are inside `research/` and ignored by Git.

The default is **DA2-derived geometry + SlimSAM box masks + EdgeDrawing proposals**. It produces automatic proposals but **does not pass the grey five-face test**. `-auto` removes human box prompts and supplies wall/geometry lines without instance faces. The reference suffixes `-large`, `-marigold`, `-metric`, `-reference-small` identify models excluded from the recommended shipping stack.

`-fan` is an additional classical common-junction/shape-prior ablation. It uses EdgeDrawing and SlimSAM silhouettes, reads no annotation, and may abstain. It did not solve the grey support reliably.

## Fresh macOS environment

Python 3.12, Apple Silicon, and the macOS developer command-line tools are required for the tested MPS path. The exact installed versions are in `requirements-lock.txt`. The bootstrap used `uv`; if `uv` is installed:

```sh
uv venv --python 3.12 research/.venv
uv pip install --python research/.venv/bin/python "setuptools<81" wheel
uv pip install --python research/.venv/bin/python --no-build-isolation --no-deps -r research/requirements-lock.txt
research/.venv/bin/python research/scripts/reproduce.py --references
```

`--no-deps` is intentional for the full freeze: old MMCV declares `opencv-python`, while these experiments need `opencv-contrib-python`'s EdgeDrawing. Installing both wheels into one environment can replace the `cv2` module. The lock includes the full installed dependency set. MMCV is used only for Metric3D configuration; no CUDA ops were built.

ELSED's original setup failed without CMake. `build_elsed.py` now builds OpenCV 4.12 core/imgproc into `research/.cache/opencv-install` and compiles the official detector with a small modern-pybind CMake wrapper. No detector algorithm was edited and no system OpenCV installation is needed. CMake and pybind11 are included in the full lock.

For only the classical/editable graph experiments, a small venv with NumPy, Pillow, OpenCV-contrib, SciPy, scikit-image, scikit-learn and Shapely is enough:

```sh
research/.venv/bin/python research/scripts/run_classical.py
research/.venv/bin/python research/scripts/review_graph.py
```

## Explicit corrections

`review_graph.py --edits path/to/edits.json` accepts an image name, object outlines and arbitrary connected crease polylines in processed-image pixels; it polygonizes the graph and renders flat faces. See `reviewed-grey.json`. This example explicitly transcribes the user's red annotation and returns five faces. **It is not an inferred result, training data, or an accuracy score.** Automatic inference never reads it or `evaluation-annotation.json`.

`prompts.json` contains normalized human object boxes shared by all four SAM comparisons. These are object proposals, not traced facets. The automatic extraction claim is limited to geometry inside those masks.

## Browser checks

`browser-bench.html` and `moge-bench.html` are localhost-only measurement harnesses. The `.mjs` drivers use the existing Playwright package and system Google Chrome; they write results and screenshots into this directory. They do not publish or deploy anything.

DA2 uses local snapshots of `onnx-community/depth-anything-v2-small`, including `config.json`, `preprocessor_config.json`, `onnx/model_quantized.onnx` and `onnx/model_fp16.onnx`, under `models/browser/onnx-community/depth-anything-v2-small/`. `browser-models.py` prepares this tree. Slow downloads can use `download_weights.py`, which checks the publisher's SHA-256 and revision before publishing to the HF cache. Link or copy the verified ONNX files into the browser tree.

```sh
research/.venv/bin/python research/scripts/browser-models.py
node research/scripts/browser-bench.mjs
research/.venv/bin/python research/scripts/export_moge.py
node research/scripts/moge-bench.mjs
```

The MoGe export includes the neural forward pass only, at 512×384/1200 tokens. It excludes focal/shift recovery and is a reference experiment. Desktop Chrome is not an iPhone/Android benchmark.

## Evidence files

- `runs.jsonl`: append-only actual successes, errors and retries; repeated image/method pairs are reruns.
- `timings.json`: latest successful inference per method/image, generated by `summarize_runs.py`; the first image is separate from subsequent samples. Earlier runs remain in `runs.jsonl`.
- `evaluation.json`: approximate grey-boundary and face matching, not a multi-image ground-truth benchmark.
- `browser-results.json`, `moge-browser-results.json`, `moge-export.json`: actual browser/export evidence.
- `robustness.json`: seven synthetic multiplicative-shadow checks with MoGe Small.
- `sources/`: dated primary-source snapshots, repository commits, checkpoint revisions, byte sizes and upstream hashes.
- `raw/`: ignored local numeric arrays; regenerated by the scripts. Model and cache files are deliberately not committed.

The fixtures, source records, scripts and generated PNGs are committed locally. No production application source was changed.
