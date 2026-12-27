// The renderer of the game in a browser: the same C++ as on a phone, drawn with WebGL 2.
#include <emscripten/emscripten.h>
#include <emscripten/html5.h>

#include <cstring>
#include <memory>

#define SOKOL_GFX_IMPL
#include "../../packages/game-native/cpp/third_party/sokol/sokol_gfx.h"

#include "../../packages/game-native/cpp/gpu/FrameBuilder.h"
#include "../../packages/game-native/cpp/gpu/SceneRenderer.h"

using namespace voidroll::gpu;

namespace {
std::unique_ptr<SceneRenderer> renderer;
FrameBuilder builder;
Frame frame;
Look look;
int width = 0, height = 0;
} // namespace

extern "C" {

EMSCRIPTEN_KEEPALIVE bool engine_start(const char* canvas) {
  EmscriptenWebGLContextAttributes attributes;
  emscripten_webgl_init_context_attributes(&attributes);
  attributes.majorVersion = 2;
  attributes.alpha = attributes.depth = attributes.stencil = attributes.antialias = false;
  attributes.powerPreference = EM_WEBGL_POWER_PREFERENCE_HIGH_PERFORMANCE;
  const auto context = emscripten_webgl_create_context(canvas, &attributes);
  if (context <= 0 || emscripten_webgl_make_context_current(context) != EMSCRIPTEN_RESULT_SUCCESS) return false;
  sg_environment environment{};
  environment.defaults.color_format = SG_PIXELFORMAT_RGBA8;
  environment.defaults.depth_format = SG_PIXELFORMAT_NONE;
  environment.defaults.sample_count = 1;
  renderer = std::make_unique<SceneRenderer>(environment);
  return renderer->ready();
}

EMSCRIPTEN_KEEPALIVE void engine_resize(
    int w, int h, int cellWidth, int cellHeight, int atlasWidth, int atlasHeight,
    const uint8_t* pixels, const uint8_t* shades) {
  width = w;
  height = h;
  Glyphs glyphs;
  glyphs.width = atlasWidth;
  glyphs.height = atlasHeight;
  glyphs.cellWidth = static_cast<float>(cellWidth);
  glyphs.cellHeight = static_cast<float>(cellHeight);
  glyphs.pixels.assign(pixels, pixels + static_cast<size_t>(atlasWidth) * static_cast<size_t>(atlasHeight));
  glyphs.shades.assign(shades, shades + 256);
  renderer->setGlyphs(glyphs);
  builder.resize(w, h);
}

EMSCRIPTEN_KEEPALIVE bool engine_look(const float* numbers, int count) {
  if (static_cast<size_t>(count) * sizeof(float) != sizeof(Look)) return false;
  std::memcpy(&look, numbers, sizeof(Look));
  return true;
}

EMSCRIPTEN_KEEPALIVE void engine_burst(int kind, int count) {
  builder.emit(static_cast<voidroll::Burst>(kind), count);
}

EMSCRIPTEN_KEEPALIVE void engine_reset() {
  builder.reset();
}

EMSCRIPTEN_KEEPALIVE bool engine_draw(const double* scene, int length) {
  if (!builder.build(scene, static_cast<size_t>(length), look, frame)) return false;
  sg_swapchain screen{};
  screen.width = width;
  screen.height = height;
  screen.sample_count = 1;
  screen.color_format = SG_PIXELFORMAT_RGBA8;
  screen.depth_format = SG_PIXELFORMAT_NONE;
  renderer->draw(frame, look, screen);
  return true;
}

// Boxes, balls and things of the last frame, to see how much there is to draw.
EMSCRIPTEN_KEEPALIVE int engine_count(int kind) {
  return static_cast<int>(kind == 0 ? frame.boxes.size() : kind == 1 ? frame.orbs.size() : frame.props.size());
}

} // extern "C"
