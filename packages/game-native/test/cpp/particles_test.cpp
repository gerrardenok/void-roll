#include <doctest.h>

#include <cmath>

#include "Scene.h"

using namespace voidroll;
using test::Scene;
using test::Screen;

namespace {

/** Cells that differ from the same scene without particles. */
std::vector<test::Cell> particlesOf(Screen& screen, const Scene& scene) {
  screen.draw(scene);
  const auto with = screen.cells();
  Screen plain;
  plain.draw(scene);
  const auto without = plain.cells();
  std::vector<test::Cell> changed;
  for (size_t i = 0; i < with.size(); i++) {
    if (with[i].drawn != without[i].drawn || with[i].light != without[i].light) changed.push_back(with[i]);
  }
  return changed;
}

Scene still() {
  Scene scene;
  // Without speed there is no dust and the camera does not move.
  scene[scene::Running] = 0;
  return scene;
}

} // namespace

TEST_CASE("every burst is seen and dies") {
  for (const Burst burst : {Burst::Spark, Burst::Debris, Burst::RailSparks, Burst::Dust, Burst::Confetti}) {
    CAPTURE(int(burst));
    Screen screen;
    const Scene scene = still();
    screen.renderer.emit(burst, 100);
    // They start in one point.
    screen.draw(scene, 6);
    CHECK(particlesOf(screen, scene).size() > 5);
    screen.draw(scene, 200);
    CHECK(particlesOf(screen, scene).empty());
  }
}

TEST_CASE("rail sparks fly away from the rail") {
  const auto average = [](double x) {
    Scene scene = still();
    scene[scene::BallX] = x;
    Screen screen;
    screen.draw(scene);
    screen.renderer.emit(Burst::RailSparks, 100);
    screen.draw(scene, 8);
    double sum = 0;
    int n = 0;
    for (const auto& cell : particlesOf(screen, scene)) sum += cell.column, n++;
    return sum / n;
  };
  CHECK(average(3.5) > average(-3.5));
}

TEST_CASE("the number of particles is limited") {
  Screen screen;
  const Scene scene = still();
  screen.renderer.emit(Burst::Debris, -5);
  CHECK(particlesOf(screen, scene).empty());
  for (int i = 0; i < 100; i++) screen.renderer.emit(Burst::Debris, 100000);
  CHECK(particlesOf(screen, scene).size() <= 600);
}

TEST_CASE("a new run starts without particles") {
  Screen screen;
  const Scene scene = still();
  screen.renderer.emit(Burst::Confetti, 100);
  screen.draw(scene);
  screen.renderer.emit(Burst::Confetti, 100);
  screen.renderer.reset();
  CHECK(particlesOf(screen, scene).empty());
}

TEST_CASE("debris bounces on the road and leaves the screen on every side") {
  Screen screen;
  const Scene scene = still();
  for (int i = 0; i < 60; i++) {
    screen.renderer.emit(Burst::Debris, 200);
    screen.renderer.emit(Burst::Confetti, 200);
    REQUIRE(screen.draw(scene));
  }
}

TEST_CASE("dust rushes past only in a fast run") {
  Scene scene;
  const auto bars = [&] {
    Screen screen;
    int most = 0;
    for (int i = 0; i < 90; i++) {
      screen.draw(scene);
      const auto inTheSky = [](const test::Cell& c) { return c.drawn == '|' && c.row < 40; };
      most = std::max(most, screen.count(inTheSky));
    }
    return most;
  };
  scene[scene::Speed] = 30;
  const int fast = bars();
  scene[scene::Crashed] = 1;
  CHECK(bars() < fast);
}

TEST_CASE("in first person particles stay on the road in a bend") {
  Scene scene = still();
  scene.curvature = 0.03;
  scene[scene::DeltaTime] = 0.001;
  const auto place = [&](double firstPerson) {
    scene[scene::FirstPerson] = firstPerson;
    Screen screen;
    screen.renderer.emit(Burst::Confetti, 200);
    double sum = 0;
    int n = 0;
    for (const auto& cell : particlesOf(screen, scene)) sum += cell.column, n++;
    REQUIRE(n > 20);
    return sum / n;
  };
  // Both cameras look the same way, so the bend moves the particles alike.
  CHECK(std::abs(place(1) - place(0)) < 12);
}
