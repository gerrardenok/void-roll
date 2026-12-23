#include <doctest.h>

#include "Scene.h"

using namespace voidroll;
using test::Scene;
using test::Screen;

namespace {

Scene loading(double progress) {
  Scene scene;
  scene[scene::Loading] = 1;
  scene[scene::Progress] = progress;
  scene[scene::DeltaTime] = 0.2;
  return scene;
}

} // namespace

TEST_CASE("the ring fills up with the progress") {
  const auto done = [](double progress) {
    Screen screen;
    screen.draw(loading(progress), 5);
    CHECK(screen.ball() > 100);
    return screen.danger();
  };
  const int half = done(0.5);
  CHECK(done(0) < half);
  CHECK(half < done(1));
}

TEST_CASE("the ball turns unless motion is reduced") {
  for (const double calm : {0.0, 1.0}) {
    CAPTURE(calm);
    Screen screen;
    Scene scene = loading(1);
    scene[scene::ReducedMotion] = calm;
    screen.draw(scene, 60);
    const auto before = screen.grid;
    screen.draw(scene);
    CHECK((screen.grid == before) == (calm == 1));
  }
}
