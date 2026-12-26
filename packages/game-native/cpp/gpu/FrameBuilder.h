#pragma once

#include "../AsciiRenderer.h"
#include "Frame.h"

namespace voidroll::gpu {

/**
 * Turns a scene of the game into boxes and balls for the video chip. It reads the same buffer and
 * moves the same camera as the renderer of characters, so both show the same view.
 */
class FrameBuilder : public AsciiRenderer {
 public:
  void resize(double width, double height);
  // Returns false when a number of the scene is wrong. The frame is reused, so it stops growing.
  bool build(const double* scene, size_t length, const Look& look, Frame& frame);

 private:
  void buildLoading(const Look& look, Frame& frame);
  void buildTrack(Frame& frame);
  void buildRails(Frame& frame);
  void buildArches(Frame& frame);
  void buildObstacles(Frame& frame);
  void buildDecks(Frame& frame);
  void buildOrbs(const Look& look, Frame& frame);
  int biomeAt(double s) const;
  double shareAt(double s) const;
  float paintAt(double s, Paint paint) const;
  void look(Frame& frame) const;

  double width_ = 1, height_ = 1;
};

} // namespace voidroll::gpu
