cmake_minimum_required(VERSION 3.13)

set(CPP_DIR ${CMAKE_CURRENT_SOURCE_DIR}/../cpp)
file(GLOB SOURCES CONFIGURE_DEPENDS
     ${CPP_DIR}/*.cpp ${CPP_DIR}/gpu/*.cpp ${CMAKE_CURRENT_SOURCE_DIR}/src/main/cpp/*.cpp)
add_library(voidroll-ascii-renderer STATIC ${SOURCES})
target_include_directories(voidroll-ascii-renderer PUBLIC ${CPP_DIR})
target_compile_definitions(voidroll-ascii-renderer PRIVATE SOKOL_GLES3)
target_compile_features(voidroll-ascii-renderer PUBLIC cxx_std_20)
# The renderer is too slow for 60 fps without optimization, even in debug builds.
target_compile_options(voidroll-ascii-renderer PRIVATE -O2)
target_link_libraries(voidroll-ascii-renderer ReactAndroid::reactnative ReactAndroid::jsi
                      EGL GLESv3 android log)
# Nothing in C++ calls the functions for Kotlin, and the linker would leave them out.
target_link_options(voidroll-ascii-renderer INTERFACE
                    -Wl,-u,Java_com_voidroll_gamenative_SceneSurface_setSurface)
