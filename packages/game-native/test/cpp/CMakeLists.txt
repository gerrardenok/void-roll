# Unit tests of the renderer, without React Native: npm run test:cpp
cmake_minimum_required(VERSION 3.24)
project(void-roll-renderer-tests CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
option(COVERAGE "Measure the coverage instead of looking for memory errors (Clang only)" OFF)

set(DOCTEST ${CMAKE_BINARY_DIR}/doctest/doctest.h)
file(DOWNLOAD https://raw.githubusercontent.com/doctest/doctest/v2.5.3/doctest/doctest.h ${DOCTEST}
     EXPECTED_HASH SHA256=cfd518a3ef90f67e1f3ba514df23fb3627437de1a2feeba78cf5062a40021421)

set(CPP_DIR ${CMAKE_CURRENT_SOURCE_DIR}/../../cpp)
file(GLOB SOURCES CONFIGURE_DEPENDS ${CPP_DIR}/*.cpp ${CPP_DIR}/gpu/FrameBuilder.cpp ${CPP_DIR}/gpu/Scenery.cpp ${CMAKE_CURRENT_SOURCE_DIR}/*.cpp)
# The module needs a JavaScript engine. It only checks the arguments and calls the renderer.
list(REMOVE_ITEM SOURCES ${CPP_DIR}/AsciiRendererModule.cpp)

add_executable(renderer-tests ${SOURCES})
target_include_directories(renderer-tests PRIVATE ${CPP_DIR})
target_include_directories(renderer-tests SYSTEM PRIVATE ${CMAKE_BINARY_DIR}/doctest)
target_compile_options(renderer-tests PRIVATE -Wall -Wextra -Wshadow -Wconversion -Wno-sign-conversion -Werror)
if(COVERAGE)
  set(CHECKS -O0 -fprofile-instr-generate -fcoverage-mapping)
else()
  set(CHECKS -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all)
  if(CMAKE_CXX_COMPILER_ID MATCHES Clang)
    list(APPEND CHECKS -fsanitize=float-cast-overflow)
  endif()
endif()
target_compile_options(renderer-tests PRIVATE ${CHECKS})
target_link_options(renderer-tests PRIVATE ${CHECKS})

enable_testing()
add_test(NAME renderer COMMAND renderer-tests)
