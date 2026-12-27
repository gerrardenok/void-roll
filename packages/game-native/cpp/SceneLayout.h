#pragma once

#include <cstddef>

// Layout of the scene buffer. Keep in step with src/scene.ts.
namespace voidroll::scene {

enum Header : size_t {
  Time,
  DeltaTime,
  Loading,
  Progress,
  Distance,
  BallX,
  BallHeight,
  Speed,
  Crashed,
  Falling,
  FirstPerson,
  Running,
  ReducedMotion,
  Lean,
  FreeShare,
  CloseUp,
  BallPattern,
  DarkSecondColor,
  Roll,
  FirstMetre = Roll + 9,
  MetreCount,
  BiomeCount,
  ObstacleCount,
  GateCount,
  SparkCount,
  DeckCount,
  Holiday,
  HeaderSize,
};

// Per metre: height, lift, curvature, rail.
constexpr size_t kMetreSize = 4;
// Biome, from, to.
constexpr size_t kBiomeSize = 3;
// Type, z, length, full, live left, live right, live z, live height.
constexpr size_t kObstacleSize = 8;
// Z.
constexpr size_t kGateSize = 1;
// Z, x.
constexpr size_t kSparkSize = 2;
// Metre, left, right, height.
constexpr size_t kDeckSize = 4;

} // namespace voidroll::scene

// Numbers of the level generator, see packages/level-generator/src/types.ts.
namespace voidroll {

enum Biome { Wasteland, Canyon, City, Arches, Spikes, Ocean, Forest, Void };
enum ObstacleType { Pit, Wall, SlidingWall, Trapdoor, Beam, Riser, Boulder };

} // namespace voidroll
