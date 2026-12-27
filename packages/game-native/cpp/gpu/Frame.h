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
enum BoxKind {
  PlainBox, RailBox, ObstacleBox, PitBox, CheckerBox, DeckBox, BuildingBox, GiftBox
};
enum OrbKind { BallOrb, BoulderOrb, SparkOrb, SplinterOrb, CapOrb };
enum PropKind {
  FirProp, CrystalProp, RockProp, ColumnProp, RingProp, ShipProp, StationProp, BaubleProp, StarProp
};

struct Box {
  Vec4 across; // left, right, bottom, top
  Vec4 along;  // from, to, kind, 1 when the heights do not follow the road
  Vec4 paint;  // pair of colors, light, share of the danger color, a number of its own
};
struct Orb {
  Vec4 where; // across, height, s, 1 when the height does not follow the road
  Vec4 shape; // size across, size up, kind, light
  Vec4 tone;
};
// A thing turned on a lathe: a tree, a rock, a toy.
struct Prop {
  Vec4 where; // across, height over the land, s, 1 when the height is of the world
  Vec4 shape; // radius, height, kind, a number of its own from 0 to 1
  Vec4 tone;  // color, light
  Vec4 extra; // snow, lamps, turns in 1000 seconds, how far a ring lies back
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
  Vec4 arrows, decor;
  std::array<Vec4, 3> roll{};
  Vec4 skyView, planets, stars;

  std::vector<Box> boxes;
  std::vector<Orb> orbs;
  std::vector<Prop> props;
  bool snowfall = false;
  // The loading screen has only the sky and the ball.
  bool world = false;
  int metres = 0;
  // The characters get quieter at speed, and their rows stand further apart, metres.
  float calm = 1, rowGap = 0;
  int pattern = 0;
  bool darkSecond = false;
};

} // namespace voidroll::gpu
