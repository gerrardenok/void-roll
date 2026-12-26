#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <random>
#include <vector>

#include "SceneLayout.h"

namespace voidroll {

// Bursts of particles. Keep in step with src/scene.ts.
enum class Burst { Spark = 0, Debris = 1, RailSparks = 2, Dust = 3, Confetti = 4 };

// What a cell shows, for its colors. Keep in step with src/scene.ts.
enum class Part { Sky, Road, Edge, Obstacle, Land, Structure, Ball, Particle };
constexpr int kParts = 8;

/**
 * Draws one frame of the game into a grid of characters.
 *
 * Every cell takes four bytes: the glyph (the high bit is set when the glyph was
 * chosen on purpose and not by brightness), the brightness, the color, and the material.
 * Color: 0..127 mixes the material with the danger color, 128..255 with the ball color.
 * Material: the location times kParts plus the part. The sky belongs to no location: it is
 * seen over all of them at once.
 */
class AsciiRenderer {
 public:
  // brightnessGlyphs has 256 items: a glyph for every brightness.
  void resize(int columns, int rows, double cellWidth, double cellHeight, const uint8_t* brightnessGlyphs);

  // Forgets the camera and the particles of the previous run.
  void reset();

  void emit(Burst burst, int count);

  // Returns false when the buffers do not match the layout or a number is not finite.
  bool render(const double* scene, size_t sceneLength, uint8_t* grid, size_t gridLength);

 private:
  static constexpr double kGlow = 0.13;
  static constexpr double kRoadHalf = 4;
  static constexpr double kBallRadius = 0.78;
  // Roads over one another that a column can remember.
  static constexpr size_t kSlabs = 4;

  struct Obstacle {
    int type;
    double z, length;
    bool full;
    double left, right, liveZ, height;
    // Height drawn at the current slice.
    double shown;
    bool isPit() const { return type == Pit || type == Trapdoor; }
  };
  struct Deck {
    double left, right, height;
    // Height over the road at the current slice.
    double above;
  };
  struct BiomeSpan {
    int biome;
    double from, to;
  };
  struct Spark {
    double z, x;
  };
  struct Particle {
    double s, x, y;
    double vs, vx, vy;
    double gravity;
    double tint;
    double life;
    int glyph;
  };
  // What a column shows at one depth.
  struct Ground {
    double height = 0;
    int obstacleType = -1;
    // 0 is land, 1 a neighbouring stretch of the road, 2 a pillar.
    int deck = 0;
    // Made by people: an arch, a gate or a bridge.
    bool built = false;
  };
  // Camera and light shared by a whole slice across the view.
  struct Slice {
    double z, dz, s;
    double roadY, scale, fog;
    double curvature, cellWidth, center;
    double pool;
    bool crossLine, wideBand, arrows;
    int64_t metre;
  };
  struct Cell {
    double brightness;
    double tint;
    int glyph;
  };

  bool parse(const double* scene, size_t length);
  double at(const std::vector<double>& values, double z) const;
  const std::vector<Deck>& decksAt(int64_t metre) const;

  void updateCamera();
  double menuShift(double ballY, double room) const;
  void drawWorld();
  void prepareSlice(Slice& slice);
  void drawSlice(const Slice& slice);
  void drawArch(const Slice& slice, int column, double u, double tilt);
  size_t slabOf(int column, double height, bool& open) const;
  void drawOverhead(const Slice& slice, int column, double u, double tilt);
  void drawBeam(const Slice& slice, int column, double u, double tilt);
  void drawSparks(const Slice& slice);
  Ground groundAt(double u, double s);
  double sceneryAt(double u, double s) const;
  Cell surface(const Slice& slice, const Ground& ground, double u, double leftHeight) const;
  Cell roadSurface(const Slice& slice, double u) const;
  Cell land(const Slice& slice, const Ground& ground, double u, double leftHeight) const;
  // Returns false when the cell stays empty and shows the sky.
  bool face(const Slice& slice, const Ground& ground, double u, double wallY, Cell& cell) const;
  void drawSky();
  Cell skyAt(double angle, double elevation) const;
  void drawBall(double x, double y, double radius, double dim);
  void drawParticles();
  void drawLoading();
  void drawLoadingRing(double x, double y, double radius, bool front);
  void paint(Part part) {
    const int biome = part == Part::Sky ? 0 : biome_;
    material_ = static_cast<uint8_t>(biome * kParts + static_cast<int>(part));
  }
  // Runs for every cell of the screen, so it stays here to be inlined.
  void put(size_t index, double brightness, double tint, int glyph) {
    const auto level = static_cast<int>(std::clamp(brightness, 0.0, 1.0) * 255);
    uint8_t* cell = grid_ + index * 4;
    cell[0] = glyph != 0 ? static_cast<uint8_t>(glyph | 0x80)
                         : brightnessGlyphs_[static_cast<size_t>(level)];
    // 0 means that nothing is drawn here yet.
    cell[1] = static_cast<uint8_t>(std::max(1, level));
    cell[2] = static_cast<uint8_t>(tint < 0 ? 128 - tint * 127 : tint * 127);
    cell[3] = material_;
  }
  bool filled(size_t index) const { return grid_[index * 4 + 1] != 0; }
  size_t cellAt(int column, int row) const {
    return static_cast<size_t>(row) * static_cast<size_t>(columns_) + static_cast<size_t>(column);
  }
  // The first row below a point of the screen.
  int rowOf(double y) const { return static_cast<int>(std::ceil(y / cellHeight_ - 0.5)); }
  double random() { return uniform_(engine_); }

  int columns_ = 0;
  int rows_ = 0;
  double cellWidth_ = 1;
  double cellHeight_ = 1;
  std::array<uint8_t, 256> brightnessGlyphs_{};
  uint8_t* grid_ = nullptr;
  uint8_t material_ = 0;

  // Scene of the current frame.
  const double* header_ = nullptr;
  int64_t firstMetre_ = 0;
  std::vector<double> heights_, lifts_, curvatures_, rails_;
  std::vector<BiomeSpan> biomes_;
  std::vector<Obstacle> obstacles_;
  std::vector<double> gates_;
  std::vector<Spark> sparks_;
  std::vector<std::vector<Deck>> decks_;

  // Camera that moves smoothly between frames.
  double cameraRoll_ = 0;
  double freeShare_ = 1;
  double menuLift_ = 0;
  double zoom_ = 1;
  double rush_ = 0;
  // Grows from 0 to 1 with the speed and takes away the patterns that would flicker.
  double fast_ = 0;
  double yaw_ = 0;
  double lastDistance_ = 0;
  double progress_ = 0;
  bool fresh_ = true;
  std::array<double, 9> loadingRoll_{1, 0, 0, 0, 1, 0, 0, 0, 1};

  // Camera of the current frame.
  double focal_ = 1, horizon_ = 0, cameraY_ = 0, cameraX_ = 0, centerX_ = 0;
  double back_ = 5, cameraS_ = 0, turn_ = 0, bend_ = 0;
  double planetRadius_ = 0.3, planetElevation_ = 0.5;
  double time_ = 0, waterTime_ = 0;
  bool calm_ = false, firstPerson_ = false, voidAhead_ = false;

  // Current slice.
  int biome_ = 0;
  double biomeShare_ = 0, liftNow_ = 0, edge_ = 4.4;
  bool railNow_ = false, arch_ = false, gate_ = false, pillar_ = false, beam_ = false;
  int sliceNumber_ = 0;
  std::vector<Obstacle*> active_, shadows_;
  std::vector<Deck> sideDecks_, overDecks_;
  std::vector<int> top_;
  std::vector<double> lastHeight_;
  std::vector<double> slabY_, slabHeight_;
  std::vector<int> slabSlice_;

  std::vector<Particle> particles_;
  std::vector<std::pair<Burst, int>> pending_;
  std::mt19937 engine_{7};
  std::uniform_real_distribution<double> uniform_{0, 1};
};

} // namespace voidroll
