#!/bin/sh
# Compiles the renderer of the game for a browser into build/engine.js. Emscripten lives in
# prototypes/.emsdk and is downloaded on the first start, about 1.6 GB.
set -e
cd "$(dirname "$0")/.."
if [ ! -x .emsdk/upstream/emscripten/em++ ]; then
  [ -d .emsdk ] || git clone --depth 1 https://github.com/emscripten-core/emsdk.git .emsdk
  .emsdk/emsdk install latest
  .emsdk/emsdk activate latest
  rm -rf .emsdk/downloads
fi
mkdir -p build
CPP=../packages/game-native/cpp
EM_CONFIG="$PWD/.emsdk/.emscripten" .emsdk/upstream/emscripten/em++ -std=c++20 -O2 -DSOKOL_GLES3 -DNDEBUG \
  "$CPP/AsciiRenderer.cpp" "$CPP/Ball.cpp" "$CPP/BallPattern.cpp" "$CPP/Particles.cpp" \
  "$CPP/Sky.cpp" "$CPP/Surfaces.cpp" "$CPP/World.cpp" \
  "$CPP/gpu/FrameBuilder.cpp" "$CPP/gpu/Scenery.cpp" "$CPP/gpu/SceneRenderer.cpp" engine/web.cpp \
  -o build/engine.js \
  -sMODULARIZE -sEXPORT_ES6 -sSINGLE_FILE -sENVIRONMENT=web -sALLOW_MEMORY_GROWTH \
  -sMIN_WEBGL_VERSION=2 -sMAX_WEBGL_VERSION=2 -sFILESYSTEM=0 \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8
