#pragma once

#include <array>
#include <cstddef>
#include <vector>

namespace voidroll::gpu {

struct Vec4 {
  float x = 0, y = 0, z = 0, w = 0;
};

// Keep in step with scene.glsl.
constexpr size_t kTrack = 152;
constexpr size_t kColors = 64;
constexpr size_t kBlockers = 8;

// Parts of the palette, two colors each.
enum Paint { RoadPaint, EdgePaint, LandPaint, StructurePaint, kPaints };
enum BoxKind { PlainBox, RailBox, ObstacleBox, PitBox, CheckerBox, DeckBox };
enum OrbKind { BallOrb, BoulderOrb, SparkOrb, SplinterOrb };

struct Box {
  Vec4 across; // left, right, bottom, top
  Vec4 along;  // from, to, kind, 1 when the heights do not follow the road
  Vec4 paint;  // pair of colors, light, share of the danger color
};
struct Orb {
  Vec4 where; // across, height, s, 1 when the height does not follow the road
  Vec4 shape; // size across, size up, kind, light
  Vec4 tone;
};

// The colors that the player and the locations choose.
struct Look {
  std::array<Vec4, kColors> colors{};
  Vec4 danger, ball, second, skyInk, skyFill, particle;
};

// Everything the video chip needs for one picture. Plain numbers, so tests can look at them.
struct Frame {
  // The blocks of scene.glsl.
  Vec4 lens, tilt{1, 0, 0, 0}, eye, clock;
  std::array<Vec4, kTrack> track{};
  Vec4 ball, arches;
  std::array<Vec4, kBlockers> blockers{}, blockerInfo{};
  Vec4 arrows;
  std::array<Vec4, 3> roll{};
  Vec4 skyView, planets, stars;

  std::vector<Box> boxes;
  std::vector<Orb> orbs;
  // The loading screen has only the sky and the ball.
  bool world = false;
  int metres = 0;
  // The characters get quieter at speed, and their rows stand further apart, metres.
  float calm = 1, rowGap = 0;
  int pattern = 0;
  bool darkSecond = false;
};

} // namespace voidroll::gpu
