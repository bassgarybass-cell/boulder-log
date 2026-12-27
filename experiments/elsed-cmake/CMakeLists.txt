cmake_minimum_required(VERSION 3.15)
project(strategy_c_elsed LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 14)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
find_package(OpenCV REQUIRED COMPONENTS core imgproc)
find_package(Python REQUIRED COMPONENTS Interpreter Development.Module)
find_package(pybind11 CONFIG REQUIRED)
set(ELSED_SOURCE "${CMAKE_CURRENT_SOURCE_DIR}/../../research/vendor/ELSED/src")
pybind11_add_module(pyelsed
  "${ELSED_SOURCE}/PYAPI.cpp"
  "${ELSED_SOURCE}/ELSED.cpp"
  "${ELSED_SOURCE}/EdgeDrawer.cpp"
  "${ELSED_SOURCE}/FullSegmentInfo.cpp")
target_include_directories(pyelsed PRIVATE "${ELSED_SOURCE}" ${OpenCV_INCLUDE_DIRS})
target_link_libraries(pyelsed PRIVATE ${OpenCV_LIBS})
