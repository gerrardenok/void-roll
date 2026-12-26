#include <algorithm>
#include <array>
#include <cmath>
#include <doctest.h>

#include "Scene.h"
#include "gpu/FrameBuilder.h"

using namespace voidroll;
using namespace voidroll::gpu;
using test::Scene;
using test::Screen;

namespace {

constexpr double kWidth = 800, kHeight = 1700;

struct Builder : FrameBuilder {
  Frame frame;
  Look look;
  Builder() { resize(kWidth, kHeight); }
  bool draw(const Scene& scene) {
    const auto data = scene.data();
    return build(data.data(), data.size(), look, frame);
  }
  long count(BoxKind kind) const {
    return std::count_if(frame.boxes.begin(), frame.boxes.end(), [&](const Box& box) {
      return box.along.z == static_cast<float>(kind);
    });
  }
  // The place on the screen of a point over the road, as bend and project of the shader find it.
  struct Point {
    double x, y;
  };
  Point place(double u, double y, double s, double middle) const {
    const auto i = static_cast<size_t>(middle - frame.eye.w);
    const double slope = (frame.track[i + 1].z - frame.track[i - 1].z) / 2;
    const double size = std::sqrt(1 + slope * slope), along = s - middle;
    const double x = frame.track[i].z + (u + along * slope) / size - frame.eye.x;
    const double z = middle + (along - u * slope) / size - frame.eye.z;
    const double up = y + frame.track[i].x - frame.eye.y;
    const Vec4& t = frame.tilt;
    const double qx = x - t.z * z, qy = up - t.w * z;
    const double vx = t.x * qx + t.y * qy + t.z * z, vy = t.x * qy - t.y * qx + t.w * z;
    return {
        (1 + vx * frame.lens.x / z) / 2 * kWidth,
        (1 - frame.lens.z - vy * frame.lens.y / z) / 2 * kHeight};
  }
};

} // namespace

TEST_CASE("both renderers put the ball in the same place") {
  Scene scene;
  SUBCASE("on a straight road") {}
  SUBCASE("in a bend on a hill") {
    scene.curvature = 0.01;
    scene.slope = 0.05;
  }
  SUBCASE("above a menu") { scene[scene::FreeShare] = 0.45; }
  Screen screen;
  Builder builder;
  for (int i = 0; i < 90; i++) {
    screen.draw(scene);
    builder.draw(scene);
  }
  const Vec4 ball = builder.frame.ball;
  CHECK(builder.place(ball.x, ball.y, 20, 20).y == doctest::Approx(screen.ballRow() * 17).epsilon(0.03));
}

TEST_CASE("a leaning view turns things and does not skew them") {
  Scene scene(Arches);
  Builder straight, leaning;
  Scene leaned = scene;
  leaned[scene::Lean] = 0.2;
  for (int i = 0; i < 200; i++) {
    straight.draw(scene);
    leaning.draw(leaned);
  }
  REQUIRE(std::abs(leaning.frame.tilt.y) > 0.1);
  const auto length = [](Builder::Point a, Builder::Point b) {
    return std::hypot(a.x - b.x, a.y - b.y);
  };
  const auto corners = [](const Builder& b) {
    return std::array{b.place(-5, 0, 33, 33), b.place(-5, 6, 33, 33), b.place(5, 6, 33, 33)};
  };
  const auto a = corners(straight), b = corners(leaning);
  CHECK(length(b[0], b[1]) == doctest::Approx(length(a[0], a[1])).epsilon(0.001));
  CHECK(length(b[1], b[2]) == doctest::Approx(length(a[1], a[2])).epsilon(0.001));
  // The diagonal is the same too, so the corner is still a right one.
  CHECK(length(b[0], b[2]) == doctest::Approx(length(a[0], a[2])).epsilon(0.001));
  const Vec4 ball = leaning.frame.ball;
  const auto still = straight.place(ball.x, ball.y, 20, 20), moved = leaning.place(ball.x, ball.y, 20, 20);
  CHECK(length(still, moved) < 2);
}

TEST_CASE("arches stand only in their location") {
  Builder builder;
  builder.draw(Scene(Canyon));
  const auto before = builder.count(PlainBox);
  builder.draw(Scene(Arches));
  CHECK(before == 0);
  CHECK(builder.count(PlainBox) >= 30);
  CHECK(builder.frame.arches.y > builder.frame.arches.x);
}

TEST_CASE("obstacles become boxes, pits become holes") {
  Scene scene;
  scene.obstacles = {{Wall, 40, -4, 0}, {Pit, 60, 0, 4, 3}, {Boulder, 70, -1, 1}, {Beam, 80}};
  Builder builder;
  builder.draw(scene);
  CHECK(builder.count(ObstacleBox) == 4);
  CHECK(builder.count(PitBox) == 1);
  CHECK(std::any_of(builder.frame.orbs.begin(), builder.frame.orbs.end(), [](const Orb& orb) {
    return orb.shape.z == static_cast<float>(BoulderOrb);
  }));
  // The shadow of the wall, the hole and the shadow of the boulder.
  CHECK(builder.frame.blockerInfo[0].x > 1);
  CHECK(builder.frame.blockerInfo[1].y == 1);
  CHECK(builder.frame.blockerInfo[2].x > 1);
}

TEST_CASE("a crowded road does not run out of places") {
  Scene scene;
  for (int i = 0; i < 40; i++) scene.obstacles.push_back({Wall, 25.0 + 2 * i});
  Builder builder;
  CHECK(builder.draw(scene));
  CHECK(builder.frame.blockerInfo.back().x > 0);
}

TEST_CASE("a frame takes no more memory after the first ones") {
  Scene scene(Arches);
  scene.sparks = {30, 0, 40, 1};
  Builder builder;
  const auto play = [&] {
    for (int i = 0; i < 300; i++) {
      if (i % 60 == 0) builder.emit(Burst::Debris, 170);
      scene[scene::Time] += 1.0 / 60;
      REQUIRE(builder.draw(scene));
    }
  };
  play();
  const auto boxes = builder.frame.boxes.capacity(), orbs = builder.frame.orbs.capacity();
  play();
  CHECK(builder.frame.boxes.capacity() == boxes);
  CHECK(builder.frame.orbs.capacity() == orbs);
}

TEST_CASE("the loading screen has the ball and no road") {
  Scene scene;
  scene[scene::Loading] = 1;
  scene[scene::Progress] = 0.5;
  Builder builder;
  REQUIRE(builder.draw(scene));
  CHECK_FALSE(builder.frame.world);
  CHECK(builder.frame.boxes.empty());
  CHECK(builder.frame.orbs.front().shape.z == static_cast<float>(BallOrb));
}

TEST_CASE("wrong numbers are refused") {
  Scene scene;
  scene[scene::BallX] = NAN;
  Builder builder;
  CHECK_FALSE(builder.draw(scene));
}

TEST_CASE("a bend slides past smoothly and does not tremble from side to side") {
  Scene scene;
  scene.curvature = 0.03;
  Builder builder;
  // Speeds of a calm and of a fast run, metres in a frame.
  double step = 0;
  SUBCASE("slowly") { step = 0.11; }
  SUBCASE("fast") { step = 0.43; }
  std::vector<double> columns;
  for (int i = 0; i < 160; i++) {
    scene[scene::Distance] = 20 + step * i;
    REQUIRE(builder.draw(scene));
    // A place that stays 30 metres ahead: in an even bend it must not move at all.
    const double s = builder.frame.eye.z + 30 - builder.frame.eye.w;
    const auto metre = static_cast<size_t>(s);
    const double a = builder.frame.track[metre].z, b = builder.frame.track[metre + 1].z;
    const double x = a + (b - a) * (s - static_cast<double>(metre)) - builder.frame.eye.x;
    if (i > 60) columns.push_back(x / 30 * builder.frame.lens.x / 2 * kWidth);
  }
  double most = 0;
  for (size_t i = 1; i < columns.size(); i++) {
    most = std::max(most, std::abs(columns[i] - columns[i - 1]));
  }
  CAPTURE(most);
  CHECK(most < 0.1);
}

TEST_CASE("the ball is not drawn from its own eyes and after a crash, but it falls into a pit") {
  Scene scene;
  const auto balls = [&] {
    Builder builder;
    REQUIRE(builder.draw(scene));
    return std::count_if(builder.frame.orbs.begin(), builder.frame.orbs.end(), [](const Orb& orb) {
      return orb.shape.z == static_cast<float>(BallOrb);
    });
  };
  CHECK(balls() == 1);
  SUBCASE("first person") {
    scene[scene::FirstPerson] = 1;
    CHECK(balls() == 0);
  }
  SUBCASE("crashed") {
    scene[scene::Crashed] = 1;
    CHECK(balls() == 0);
  }
  SUBCASE("falling") {
    scene[scene::Crashed] = scene[scene::Falling] = 1;
    scene[scene::BallHeight] = -5;
    CHECK(balls() == 1);
    Builder builder;
    builder.draw(scene);
    // A ball deep in a pit has no shadow on the road, and less light.
    CHECK(builder.frame.ball.w == 0);
    CHECK(builder.frame.orbs.front().shape.w < 1);
  }
}

TEST_CASE("arrows warn before an obstacle over the whole road until the ball passes it") {
  Scene scene;
  scene.obstacles = {{Wall, 40, -4, 4, 1, 1.2, true}, {Wall, 60, -4, 4, 1, 1.2, true}};
  Builder builder;
  builder.draw(scene);
  CHECK(builder.frame.arrows.x < builder.frame.arrows.y);
  CHECK(builder.frame.arrows.y < 40);
  scene[scene::Distance] = 45;
  builder.draw(scene);
  CHECK(builder.frame.arrows.x > 45);
}

TEST_CASE("what is passed goes away") {
  Scene scene;
  scene.obstacles = {{Beam, 18}, {Wall, 17}, {Wall, 2}, {Wall, 400}};
  Builder builder;
  builder.draw(scene);
  // Only the wall right behind the ball is left, and it has sunk into the road.
  REQUIRE(builder.count(ObstacleBox) == 1);
  const auto wall = std::find_if(
      builder.frame.boxes.begin(), builder.frame.boxes.end(),
      [](const Box& box) { return box.along.z == static_cast<float>(ObstacleBox); });
  CHECK(wall->across.w < 0.1);
  CHECK(builder.frame.blockerInfo[0].x == 0);
}

TEST_CASE("gates, crossing roads and sparks are built, a road without rails has only an edge") {
  Scene scene;
  scene.gates = {50};
  scene.sparks = {30, 0, 300, 1};
  scene.decks = {{40, 44, -30, 30, 9}, {60, 62, -30, -8, 0}, {170, 172, -30, 30, 9}};
  Builder builder;
  builder.draw(scene);
  CHECK(builder.count(CheckerBox) == 1);
  CHECK(builder.count(DeckBox) == 6);
  const auto sparks = std::count_if(
      builder.frame.orbs.begin(), builder.frame.orbs.end(),
      [](const Orb& orb) { return orb.shape.z == static_cast<float>(SparkOrb); });
  CHECK(sparks == 1);
  const auto highest = [&] {
    float top = -9;
    for (const Box& box : builder.frame.boxes) {
      if (box.along.z == static_cast<float>(RailBox)) top = std::max(top, box.across.w);
    }
    return top;
  };
  CHECK(highest() > 0.5);
  scene.rail = 0;
  builder.draw(scene);
  CHECK(highest() < 0.1);
}

TEST_CASE("locations follow each other and the end of the road is not passed") {
  Scene scene;
  scene.biomes = {Canyon, -100, 60, Arches, 60, 5000};
  scene.metres = 60;
  Builder builder;
  REQUIRE(builder.draw(scene));
  CHECK(builder.frame.metres == 60);
  CHECK(static_cast<int>(builder.frame.track[10].w) == Canyon);
  CHECK(static_cast<int>(builder.frame.track[56].w) == Arches);
}

TEST_CASE("less motion: the view does not lean, sparks stand still") {
  Scene scene;
  scene[scene::ReducedMotion] = 1;
  scene[scene::Lean] = 0.3;
  scene.curvature = 0.03;
  scene.sparks = {30, 0};
  Builder builder;
  const auto heightOfSpark = [&] {
    builder.draw(scene);
    const auto spark = std::find_if(
        builder.frame.orbs.begin(), builder.frame.orbs.end(),
        [](const Orb& orb) { return orb.shape.z == static_cast<float>(SparkOrb); });
    REQUIRE(spark != builder.frame.orbs.end());
    return spark->where.y;
  };
  const float before = heightOfSpark();
  scene[scene::Time] += 0.3;
  CHECK(heightOfSpark() == before);
  CHECK(builder.frame.tilt.y == 0);
}
