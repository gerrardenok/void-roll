#include <doctest.h>

#include <algorithm>
#include <cstdlib>

#include "Scene.h"

using namespace voidroll;
using test::Scene;
using test::Screen;

namespace {

/** Points from the top to the bottom of everything dangerous. */
int dangerHeight(const Screen& screen, int columns) {
  int first = 1 << 20, last = -1;
  for (size_t i = 0; i < screen.detail.size(); i += 4) {
    if (screen.detail[i + 3] % kParts != int(Part::Obstacle)) continue;
    const int row = static_cast<int>(i / 4) / (columns * kDetail);
    first = std::min(first, row);
    last = std::max(last, row);
  }
  return last < 0 ? 0 : last - first + 1;
}

} // namespace

TEST_CASE("every point is filled and knows how far it is") {
  Screen screen;
  screen.detailed = true;
  REQUIRE(screen.draw(Scene()));
  int nearest = 255;
  for (size_t i = 0; i < screen.detail.size(); i += 4) {
    REQUIRE(screen.detail[i + 1] > 0);
    const bool sky = screen.detail[i + 3] % kParts == int(Part::Sky);
    REQUIRE((screen.detail[i] == 255) == sky);
    nearest = std::min<int>(nearest, screen.detail[i]);
  }
  CHECK(nearest < 3 * kDepthUnits);
}

TEST_CASE("the ball and the particles are only made of characters") {
  Screen screen;
  screen.detailed = true;
  Scene scene;
  scene[scene::DeltaTime] = 1.0 / 60;
  screen.renderer.emit(Burst::Confetti, 100);
  REQUIRE(screen.draw(scene));
  CHECK(screen.ball() > 100);
  for (size_t i = 3; i < screen.detail.size(); i += 4) {
    REQUIRE(screen.detail[i] % kParts < int(Part::Ball));
  }
}

TEST_CASE("the loading screen has points too") {
  Screen screen;
  screen.detailed = true;
  Scene scene;
  scene[scene::Loading] = 1;
  REQUIRE(screen.draw(scene));
  for (size_t i = 0; i < screen.detail.size(); i += 4) REQUIRE(screen.detail[i] == 255);
}

TEST_CASE("a wall far away grows by points, not by whole characters") {
  Screen screen;
  screen.detailed = true;
  Scene scene;
  scene.obstacles = {{Wall, 60, -4, 4, 1, 2}};
  scene.metres = 120;
  int before = 0, largest = 0;
  for (double distance = 20; distance < 40; distance += 0.4) {
    scene[scene::Distance] = distance;
    screen.draw(scene);
    const int height = dangerHeight(screen, 80);
    if (before > 0) largest = std::max(largest, std::abs(height - before));
    before = height;
  }
  CHECK(before > kDetail);
  CHECK(largest < kDetail);
}

// A line that passes within one frame lights a whole row of the screen, like an old TV.
TEST_CASE("no row of the road flashes at speed") {
  Screen screen(124, 160);
  Scene scene;
  scene.metres = 220;
  scene[scene::Speed] = 28;
  screen.draw(scene, 120);
  screen.detailed = true;
  std::vector<std::vector<uint8_t>> frames;
  double flashes = 0, points = 0;
  for (int frame = 0; frame < 60; frame++) {
    scene[scene::Distance] += 28.0 / 60;
    screen.draw(scene);
    frames.push_back(screen.detail);
    if (frames.size() < 3) continue;
    const auto& a = frames[frames.size() - 3];
    const auto& b = frames[frames.size() - 2];
    const auto& c = frames.back();
    for (size_t i = 0; i < b.size(); i += 4) {
      if (b[i + 3] % kParts != int(Part::Road)) continue;
      points++;
      const int up = b[i + 1] - a[i + 1], down = b[i + 1] - c[i + 1];
      if (up * down > 0 && std::min(std::abs(up), std::abs(down)) > 8) flashes++;
    }
  }
  CAPTURE(flashes / points);
  CHECK(flashes < points * 0.01);
}

// Far away a mark is thinner than a row of points. It must not fall between two of them.
TEST_CASE("the line before a far pit never blinks") {
  Screen screen(124, 160);
  screen.detailed = true;
  Scene scene;
  scene.metres = 220;
  scene.obstacles = {{Pit, 70, -4, 4, 5, 0}};
  scene[scene::Speed] = 12;
  int weakest = 255;
  for (double distance = 25; distance < 55; distance += 12.0 / 60) {
    scene[scene::Distance] = distance;
    REQUIRE(screen.draw(scene));
    int brightest = 0;
    for (size_t i = 0; i < screen.detail.size(); i += 4) {
      const bool marked = screen.detail[i + 2] > 60 && screen.detail[i + 2] < 128;
      if (marked && screen.detail[i + 3] % kParts == int(Part::Road)) {
        brightest = std::max<int>(brightest, screen.detail[i + 1]);
      }
    }
    weakest = std::min(weakest, brightest);
  }
  CHECK(weakest > 120);
}
