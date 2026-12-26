#pragma once

#include <cstdint>
#include <memory>
#include <vector>

#include "Frame.h"

struct sg_environment;
struct sg_swapchain;

namespace voidroll::gpu {

// The characters, drawn by the app with its font: one byte for a pixel.
struct Glyphs {
  int width = 0, height = 0;
  float cellWidth = 1, cellHeight = 1;
  std::vector<uint8_t> pixels;
  // A glyph for every brightness.
  std::vector<uint8_t> shades;
};

/**
 * Draws frames with the video chip: first the 3D scene into a picture, then the picture as
 * characters on the screen. All buffers are made once and written again, only a new size of the
 * screen makes new pictures. Lives on one thread, and there is only one at a time.
 */
class SceneRenderer {
 public:
  explicit SceneRenderer(const sg_environment& environment);
  ~SceneRenderer();
  SceneRenderer(const SceneRenderer&) = delete;
  SceneRenderer& operator=(const SceneRenderer&) = delete;

  // False when the video chip refused something. The reason is in the log.
  bool ready() const;
  // Buffers, pictures and the rest that live in the video chip now. For the test of leaks.
  static int objects();
  void setGlyphs(const Glyphs& glyphs);
  void draw(const Frame& frame, const Look& look, const sg_swapchain& screen);

 private:
  struct Resources;
  std::unique_ptr<Resources> r_;
};

} // namespace voidroll::gpu
