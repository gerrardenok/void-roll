cmake_minimum_required(VERSION 3.13)

set(CPP_DIR ${CMAKE_CURRENT_SOURCE_DIR}/../cpp)
file(GLOB SOURCES CONFIGURE_DEPENDS ${CPP_DIR}/*.cpp)
add_library(voidroll-ascii-renderer STATIC ${SOURCES})
target_include_directories(voidroll-ascii-renderer PUBLIC ${CPP_DIR})
target_compile_features(voidroll-ascii-renderer PUBLIC cxx_std_20)
# The renderer is too slow for 60 fps without optimization, even in debug builds.
target_compile_options(voidroll-ascii-renderer PRIVATE -O2)
target_link_libraries(voidroll-ascii-renderer ReactAndroid::reactnative ReactAndroid::jsi)
