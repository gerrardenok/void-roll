#include <algorithm>
#include <doctest.h>

#include "Scene.h"

using namespace voidroll;
using test::Scene;
using test::Screen;

TEST_CASE("first person has no ball") {
  Scene scene;
  scene[scene::FirstPerson] = 1;
  Screen screen;
  REQUIRE(screen.draw(scene));
  CHECK(screen.ball() == 0);
}

TEST_CASE("the ball stays inside of a wide screen") {
  Screen wide(200, 50);
  REQUIRE(wide.draw(Scene()));
  CHECK(wide.ball() > 40);
}

TEST_CASE("the menu lifts the ball into the free part") {
  Screen screen;
  Scene scene;
  screen.draw(scene);
  const double row = screen.ballRow();
  scene[scene::FreeShare] = 0.4;
  screen.draw(scene, 120);
  CHECK(screen.ballRow() < row - 5);
  SUBCASE("and lets it down in a run") {
    scene[scene::FreeShare] = 1;
    screen.draw(scene);
    CHECK(screen.ballRow() == doctest::Approx(row).epsilon(0.05));
  }
  SUBCASE("until everything starts anew") {
    screen.renderer.reset();
    scene[scene::DeltaTime] = 0;
    screen.draw(scene);
    CHECK(screen.ballRow() == doctest::Approx(row).epsilon(0.05));
  }
}

TEST_CASE("hills and jumps keep the ball between the top and the menu") {
  for (const double share : {0.24, 0.45}) {
    for (const double closeUp : {0.0, 1.0}) {
      for (const double slope : {-0.35, -0.1, 0.0, 0.2}) {
        for (const double height : {0.0, 1.5, 3.0}) {
          CAPTURE(share);
          CAPTURE(closeUp);
          CAPTURE(slope);
          CAPTURE(height);
          Screen screen(119, 152);
          Scene scene;
          scene.slope = slope;
          scene[scene::Running] = 0;
          scene[scene::FreeShare] = share;
          scene[scene::CloseUp] = closeUp;
          scene[scene::BallHeight] = height;
          screen.draw(scene, 120);
          int first = 152, last = -1;
          for (const auto& cell : screen.cells()) {
            if (!cell.isBall()) continue;
            first = std::min(first, cell.row);
            last = std::max(last, cell.row);
          }
          CHECK(first > 0);
          CHECK(last < share * 152);
        }
      }
    }
  }
}

TEST_CASE("a close look makes the ball larger") {
  Screen screen;
  Scene scene;
  screen.draw(scene);
  const int size = screen.ball();
  scene[scene::CloseUp] = 1;
  screen.draw(scene, 120);
  CHECK(screen.ball() > size * 1.3);
}

TEST_CASE("speed widens the view only in a run") {
  Scene scene;
  scene[scene::Speed] = 30;
  Screen fast;
  fast.draw(scene, 120);
  scene[scene::Running] = 0;
  Screen demo;
  demo.draw(scene, 120);
  CHECK(fast.ball() < demo.ball());
}

TEST_CASE("the horizon leans with the phone") {
  Scene scene;
  scene[scene::Lean] = 0.3;
  Screen screen;
  const auto height = [&](bool leftHalf) {
    return screen.averageRow(
        [&](const test::Cell& c) { return c.drawn == '#' && (c.column < 40) == leftHalf; });
  };
  screen.draw(scene, 120);
  CHECK(height(true) > height(false) + 3);
}

TEST_CASE("reduced motion stands still when nothing moves") {
  for (const Biome biome : {Ocean, Void}) {
    CAPTURE(int(biome));
    Scene scene(biome);
    scene.sparks = {30, 0};
    scene.curvature = 0.02;
    scene[scene::ReducedMotion] = 1;
    const auto before = test::picture(scene);
    // Sparks turn slowly, half a turn later they look the same.
    scene[scene::Time] += 3.14159265358979 / 3;
    CHECK(test::picture(scene) == before);
    scene[scene::ReducedMotion] = 0;
    CHECK(test::picture(scene) != before);
  }
}

TEST_CASE("the sky turns with the road") {
  Scene scene(Void);
  scene.curvature = 0.02;
  Screen screen;
  screen.draw(scene);
  const auto before = screen.grid;
  scene[scene::Distance] = 23;
  screen.draw(scene);
  CHECK(screen.grid != before);
}

TEST_CASE("a full turn shows all three planets") {
  Scene scene(Void);
  scene.curvature = 0.05;
  scene[scene::ReducedMotion] = 1;
  Screen screen;
  const auto planet = [](const test::Cell& c) { return c.drawn == 0 && c.light > 60 && c.row < 30; };
  int views = 0;
  bool before = false;
  for (double distance = 20; distance < 300; distance += 10) {
    scene[scene::Distance] = distance;
    scene.from = distance - 12;
    screen.draw(scene);
    const bool now = screen.count(planet) > 30;
    views += now && !before ? 1 : 0;
    before = now;
  }
  CHECK(views == 3);
}
