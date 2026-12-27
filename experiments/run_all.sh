#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export MPLCONFIGDIR="$PWD/research/cache/matplotlib"
export TORCH_EXTENSIONS_DIR="$PWD/research/build/torch_extensions"
TASK_DEVICE="${1:-mps}"
.venv/bin/python experiments/prepare.py
if [ -x research/ocr-bin ]; then
  research/ocr-bin results/inputs/*.png > results/ocr.json
fi
.venv/bin/python experiments/benchmark.py --stage shadow --device "$TASK_DEVICE"
.venv/bin/python experiments/benchmark.py --stage sam --device "$TASK_DEVICE"
.venv/bin/python experiments/sam_variants.py --mode sam-strict --images yellow-real --device "$TASK_DEVICE"
.venv/bin/python experiments/sam_variants.py --mode efficient12 --device "$TASK_DEVICE"
.venv/bin/python experiments/sam_variants.py --mode efficient-tiles --images yellow-real --device "$TASK_DEVICE"
.venv/bin/python experiments/sam_variants.py --mode sam2 --device "$TASK_DEVICE"
.venv/bin/python experiments/benchmark.py --stage lines --methods lsd,elsed,deeplsd,hawpv3 --device "$TASK_DEVICE"
# Kornia SOLD2 uses unique_dim, unsupported on the tested PyTorch MPS version.
.venv/bin/python experiments/benchmark.py --stage lines --methods sold2 --device cpu
.venv/bin/python experiments/reconstruct.py
.venv/bin/python experiments/reconstruct.py --profile mobile --segmentation efficient12 --output results/mobile
.venv/bin/python experiments/reconstruct.py --segmentation sam2 --output results/reference-sam2
.venv/bin/python experiments/line_graph.py
.venv/bin/python experiments/line_graph.py --gap 12 --images yellow-real
.venv/bin/python experiments/line_graph.py --method elsed --images yellow-real
.venv/bin/python experiments/line_graph.py --method lsd --images yellow-real
.venv/bin/python experiments/evaluate.py
.venv/bin/python experiments/test_geometry.py
