#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
TASK_PROFILE="${1:-mobile}"
export UV_CACHE_DIR="$PWD/research/cache"
export PIP_CACHE_DIR="$PWD/research/cache/pip"
export UV_PYTHON_INSTALL_DIR="$PWD/research/python"
export UV_PYTHON_BIN_DIR="$PWD/research/python-bin"
export MPLCONFIGDIR="$PWD/research/cache/matplotlib"
export TORCH_EXTENSIONS_DIR="$PWD/research/build/torch_extensions"
if [ ! -x research/bootstrap/bin/uv ]; then
  python3 -m venv research/bootstrap
  research/bootstrap/bin/pip install uv==0.13.3
fi
if [ ! -x .venv/bin/python ]; then
  research/bootstrap/bin/uv venv --python 3.11 .venv
fi
research/bootstrap/bin/uv pip install --python .venv/bin/python -r experiments/requirements-lock.txt
.venv/bin/python experiments/fetch_assets.py --profile "$TASK_PROFILE"
export PATH="$PWD/.venv/bin:$PATH"
export CMAKE_BUILD_PARALLEL_LEVEL=6
research/bootstrap/bin/uv pip install --python .venv/bin/python --no-build-isolation ./research/vendor/pytlsd
sh experiments/build_native.sh
if [ "$(uname)" = Darwin ]; then
  mkdir -p research/module-cache
  swiftc -module-cache-path research/module-cache experiments/ocr.swift -o research/ocr-bin
fi
