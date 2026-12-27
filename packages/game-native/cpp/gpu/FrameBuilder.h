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

  // Metres before the camera and behind it where things are drawn.
  static constexpr double kNear = -4, kFar = 135;

 private:
  void buildLoading(const Look& look, Frame& frame);
  void buildTrack(Frame& frame);
  void buildRails(Frame& frame);
  void buildArches(Frame& frame);
  void buildObstacles(Frame& frame);
  void buildDecks(Frame& frame);
  void buildOrbs(const Look& look, Frame& frame);
  void buildGreeting(const Look& look, Frame& frame);
  void rollToy(Frame& frame);
  static void turnToy(double rolled, double axle, Frame& frame);
  void buildCap(const Vec4& ball, Frame& frame) const;
  // What stands beside the road, see Scenery.cpp.
  void buildScenery(const Look& look, Frame& frame);
  void addCity(const Look& look, Frame& frame);
  void addForest(const Look& look, Frame& frame);
  void addSpikes(const Look& look, Frame& frame);
  void addCanyon(const Look& look, Frame& frame);
  void addWasteland(const Look& look, Frame& frame);
  void addRuins(const Look& look, Frame& frame);
  void addStones(int biome, const Vec4& stone, double largest, Frame& frame);
  void addVoid(const Look& look, Frame& frame);
  void addDebris(const Look& look, Frame& frame);
  void addHolidayTrees(const Look& look, Frame& frame);
  void addFir(const Look& look, Frame& frame, const Vec4& where, double radius, double height,
              double seed, bool dressed);
  // Calls add(u, s, q, r) for every place of a grid that can be seen and is free.
  template <typename Add>
  void scatter(int biome, double across, double along, double reach, const Frame& frame, Add add) const;
  bool isSeen(const Frame& frame, double u, double s, double radius) const;
  bool isFree(double u, double s, double radius) const;
  double grownAt(double s) const;
  int biomeAt(double s) const;
  double shareAt(double s) const;
  float paintAt(double s, Paint paint) const;
  void look(Frame& frame) const;

  double width_ = 1, height_ = 1;
  bool holiday_ = false;
  // Where the toy was a frame ago, and how far its axle has turned into the bend.
  double toyX_ = 0, toyDistance_ = 0, axle_ = 0;
};

} // namespace voidroll::gpu
