#!/bin/sh
# Rebuilds cpp/gpu/scene.glsl.h from scene.glsl. The compiler comes from the authors of sokol:
# https://github.com/floooh/sokol-tools-bin. Set SHDC to the path of sokol-shdc.
set -e
cd "$(dirname "$0")/.."
"${SHDC:-sokol-shdc}" -i cpp/gpu/scene.glsl -o cpp/gpu/scene.glsl.h \
  -l glsl300es:metal_macos:metal_ios:metal_sim --ifdef --no-log-cmdline
