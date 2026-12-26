#pragma once

#include <cmath>
#include <cstdint>
#include <vector>

#include "AsciiRenderer.h"
#include "Glyphs.h"
#include "SceneLayout.h"

namespace voidroll::test {

struct Obstacle {
  ObstacleType type;
  double z;
  double left = -4, right = 4;
  double length = 1, height = 1.2;
  bool full = false;
};
struct Deck {
  double from, to;
  double left, right, height;
};

/** A straight flat road with the ball 20 metres from the start. Tests change what they need. */
struct Scene {
  std::vector<double> header = std::vector<double>(scene::HeaderSize, 0);
  double from = 8, metres = 153;
  std::vector<double> biomes{Canyon, -100, 5000};
  std::vector<Obstacle> obstacles;
  std::vector<double> gates;
  std::vector<double> sparks;
  std::vector<Deck> decks;
  double lift = 0, curvature = 0, slope = 0, rail = 1;

  Scene() {
    header[scene::Time] = 1;
    header[scene::DeltaTime] = 1.0 / 60;
    header[scene::Speed] = 10;
    header[scene::FreeShare] = 1;
    header[scene::Running] = 1;
    header[scene::Roll] = header[scene::Roll + 4] = header[scene::Roll + 8] = 1;
    header[scene::Distance] = 20;
  }
  explicit Scene(Biome biome) : Scene() { biomes[0] = biome; }

  double& operator[](scene::Header field) { return header[field]; }

  std::vector<double> data() const {
    std::vector<double> all = header;
    const auto count = static_cast<size_t>(metres);
    const auto metre = [&](size_t i) { return from + static_cast<double>(i); };
    for (size_t i = 0; i < count; i++) all.push_back(slope * metre(i));
    all.insert(all.end(), count, lift);
    all.insert(all.end(), count, curvature);
    all.insert(all.end(), count, rail);
    all.insert(all.end(), biomes.begin(), biomes.end());
    for (const Obstacle& o : obstacles) {
      all.insert(all.end(), {double(o.type), o.z, o.length, double(o.full), o.left, o.right, o.z, o.height});
    }
    all.insert(all.end(), gates.begin(), gates.end());
    all.insert(all.end(), sparks.begin(), sparks.end());
    double deckCount = 0;
    for (const Deck& deck : decks) {
      for (double z = deck.from; z < deck.to; z++, deckCount++) {
        all.insert(all.end(), {z, deck.left, deck.right, deck.height});
      }
    }
    all[scene::FirstMetre] = from;
    all[scene::MetreCount] = metres;
    all[scene::BiomeCount] = static_cast<double>(biomes.size()) / 3;
    all[scene::ObstacleCount] = static_cast<double>(obstacles.size());
    all[scene::GateCount] = static_cast<double>(gates.size());
    all[scene::SparkCount] = static_cast<double>(sparks.size()) / 2;
    all[scene::DeckCount] = deckCount;
    return all;
  }
};

struct Cell {
  int column, row;
  /** 0 when the character only stands for the brightness. */
  char drawn;
  int light, color;
  bool isBall() const { return color > 128; }
  bool isDanger() const { return color > 40 && color < 128; }
};

/** The renderer with a screen of a phone. */
class Screen {
 public:
  explicit Screen(int columns = 80, int rows = 100) : columns_(columns) {
    std::vector<uint8_t> shades(256);
    for (size_t i = 0; i < 256; i++) shades[i] = static_cast<uint8_t>(i * kGlyphs.size() / 256);
    renderer.resize(columns, rows, 10, 17, shades.data());
    grid.resize(static_cast<size_t>(columns) * static_cast<size_t>(rows) * 4);
  }

  bool draw(const std::vector<double>& data) {
    if (!detailed) return renderer.render(data.data(), data.size(), grid.data(), grid.size());
    detail.resize(grid.size() * kDetail * kDetail);
    return renderer.render(
        data.data(), data.size(), grid.data(), grid.size(), detail.data(), detail.size());
  }
  bool draw(const Scene& scene) { return draw(scene.data()); }
  /** Lets the camera settle. */
  void draw(const Scene& scene, int times) {
    for (int i = 0; i < times; i++) draw(scene);
  }

  std::vector<Cell> cells() const {
    std::vector<Cell> all;
    for (size_t i = 0; i < grid.size(); i += 4) {
      const int index = static_cast<int>(i / 4);
      const bool drawn = (grid[i] & 0x80) != 0;
      const char glyph = drawn ? kGlyphs[grid[i] & 0x7f] : '\0';
      all.push_back({index % columns_, index / columns_, glyph, grid[i + 1], grid[i + 2]});
    }
    return all;
  }
  template <typename Test>
  int count(Test test) const {
    int n = 0;
    for (const Cell& cell : cells()) n += test(cell) ? 1 : 0;
    return n;
  }
  int count(char glyph) const {
    return count([&](const Cell& c) { return c.drawn == glyph; });
  }
  int danger() const {
    return count([](const Cell& c) { return c.isDanger(); });
  }
  int ball() const {
    return count([](const Cell& c) { return c.isBall(); });
  }
  template <typename Test>
  double averageRow(Test test) const {
    double sum = 0;
    int n = 0;
    for (const Cell& cell : cells()) {
      if (test(cell)) sum += cell.row, n++;
    }
    return n == 0 ? -1 : sum / n;
  }
  double ballRow() const {
    return averageRow([](const Cell& c) { return c.isBall(); });
  }

  AsciiRenderer renderer;
  std::vector<uint8_t> grid, detail;
  /** Draws the points too, that is slow. */
  bool detailed = false;

 private:
  int columns_;
};

inline std::vector<uint8_t> picture(const Scene& scene) {
  Screen screen;
  screen.draw(scene);
  return screen.grid;
}

} // namespace voidroll::test
