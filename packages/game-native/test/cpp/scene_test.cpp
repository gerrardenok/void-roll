#include <doctest.h>

#include <limits>

#include "Scene.h"

using namespace voidroll;
using test::Scene;
using test::Screen;

TEST_CASE("wrong buffers are refused") {
  const std::vector<double> data = Scene().data();
  std::vector<uint8_t> grid(80 * 100 * 4);
  AsciiRenderer fresh;
  CHECK_FALSE(fresh.render(data.data(), data.size(), grid.data(), grid.size()));

  Screen screen;
  screen.detailed = true;
  CHECK(screen.draw(data));
  CHECK_FALSE(screen.renderer.render(data.data(), data.size(), grid.data(), grid.size() - 4));
  CHECK_FALSE(screen.renderer.render(
      data.data(), data.size(), grid.data(), grid.size(), screen.detail.data(), screen.detail.size() - 4));
  CHECK_FALSE(screen.renderer.render(data.data(), scene::HeaderSize - 1, grid.data(), grid.size()));
  CHECK_FALSE(screen.renderer.render(data.data(), data.size() - 1, grid.data(), grid.size()));
}

TEST_CASE("a scene needs a road, the loading screen does not") {
  Scene scene;
  SUBCASE("one metre") { scene.metres = 1; }
  SUBCASE("no scenery") { scene.biomes.clear(); }
  Screen screen;
  CHECK_FALSE(screen.draw(scene));
  scene[scene::Loading] = 1;
  CHECK(screen.draw(scene));
}

TEST_CASE("impossible counts are taken as nothing") {
  std::vector<double> data = Scene().data();
  Screen screen;
  for (const double count : {-1.0, 1e6}) {
    for (const auto field : {scene::ObstacleCount, scene::GateCount, scene::SparkCount, scene::DeckCount}) {
      data[field] = count;
    }
    CHECK(screen.draw(data));
  }
}

TEST_CASE("a number that is not finite does not reach the camera") {
  Screen screen;
  Scene scene;
  for (const double bad : {std::numeric_limits<double>::quiet_NaN(), std::numeric_limits<double>::infinity()}) {
    Scene broken;
    broken[scene::Lean] = bad;
    CHECK_FALSE(screen.draw(broken));
    broken = Scene();
    broken.lift = bad;
    CHECK_FALSE(screen.draw(broken));
  }
  CHECK(screen.draw(scene));
  CHECK(screen.ball() > 100);
}

TEST_CASE("bridges outside of the known road are skipped") {
  Scene scene;
  const auto plain = test::picture(scene);
  scene.decks = {{0, 5, -4, 4, 9}, {900, 903, -4, 4, 9}};
  CHECK(test::picture(scene) == plain);
}

TEST_CASE("a screen has at least one cell") {
  Screen screen(1, 1);
  std::vector<uint8_t> shades(256);
  screen.renderer.resize(0, -3, 10, 17, shades.data());
  CHECK(screen.draw(Scene()));
  Scene loading;
  loading[scene::Loading] = 1;
  CHECK(screen.draw(loading));
}

TEST_CASE("every cell is filled") {
  Screen screen;
  screen.draw(Scene());
  CHECK(screen.count([](const test::Cell& c) { return c.light == 0; }) == 0);
  for (size_t i = 3; i < screen.grid.size(); i += 4) REQUIRE(screen.grid[i] < (Void + 1) * kParts);
}
