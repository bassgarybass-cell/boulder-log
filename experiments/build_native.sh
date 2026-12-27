#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
TASK_ROOT="$PWD"
export PATH="$TASK_ROOT/.venv/bin:$PATH"
cmake -S research/vendor/opencv -B research/build/opencv-verified -G Ninja \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_INSTALL_PREFIX="$TASK_ROOT/research/build/opencv-install" \
  -DCMAKE_MAKE_PROGRAM="$TASK_ROOT/.venv/bin/ninja" \
  -DBUILD_LIST=core,imgproc -DBUILD_SHARED_LIBS=OFF \
  -DBUILD_TESTS=OFF -DBUILD_PERF_TESTS=OFF -DBUILD_EXAMPLES=OFF \
  -DBUILD_opencv_apps=OFF -DBUILD_opencv_python3=OFF -DBUILD_opencv_python2=OFF \
  -DBUILD_JAVA=OFF -DWITH_OPENCL=OFF -DWITH_IPP=OFF -DWITH_LAPACK=OFF \
  -DWITH_EIGEN=OFF -DWITH_ITT=OFF -DBUILD_ITT=OFF -DWITH_OPENEXR=OFF \
  -DWITH_KLEIDICV=OFF -DWITH_TIFF=OFF -DWITH_JPEG=OFF -DWITH_PNG=OFF \
  -DWITH_WEBP=OFF -DWITH_JASPER=OFF -DWITH_OPENJPEG=OFF -DWITH_AVIF=OFF \
  -DBUILD_TIFF=OFF -DBUILD_JPEG=OFF -DBUILD_PNG=OFF -DBUILD_WEBP=OFF \
  -DBUILD_OPENJPEG=OFF -DBUILD_PROTOBUF=OFF
cmake --build research/build/opencv-verified --parallel 6
cmake --install research/build/opencv-verified
cmake -S experiments/elsed-cmake -B research/build/elsed -G Ninja \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_MAKE_PROGRAM="$TASK_ROOT/.venv/bin/ninja" \
  -DOpenCV_DIR="$TASK_ROOT/research/build/opencv-install/lib/cmake/opencv4" \
  -DPython_EXECUTABLE="$TASK_ROOT/.venv/bin/python" \
  -Dpybind11_DIR="$TASK_ROOT/.venv/lib/python3.11/site-packages/pybind11/share/cmake/pybind11"
cmake --build research/build/elsed --parallel 6
