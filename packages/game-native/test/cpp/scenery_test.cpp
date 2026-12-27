#include <algorithm>
#include <cmath>
#include <doctest.h>
#include <set>
#include <tuple>

#include "BallPattern.h"
#include "Scene.h"
#include "gpu/FrameBuilder.h"

using namespace voidroll;
using namespace voidroll::gpu;
using test::Scene;

namespace {

constexpr double kRoad = 4.42;

struct Builder : FrameBuilder {
  Frame frame;
  Look look;
  Builder() {
    resize(800, 1700);
    // The locations have different colors.
    for (size_t i = 0; i < kColors; i++) look.colors[i] = {static_cast<float>(i) / kColors, 0.5f, 0.5f, 1};
  }
  void draw(const Scene& scene) {
    const auto data = scene.data();
    REQUIRE(build(data.data(), data.size(), look, frame));
  }
  long things(PropKind kind) const {
    return std::count_if(frame.props.begin(), frame.props.end(), [&](const Prop& prop) {
      return prop.shape.z == static_cast<float>(kind);
    });
  }
  long boxes(BoxKind kind) const {
    return std::count_if(frame.boxes.begin(), frame.boxes.end(), [&](const Box& box) {
      return box.along.z == static_cast<float>(kind);
    });
  }
};

Scene at(Biome biome, double distance, bool holiday = false) {
  Scene scene(biome);
  scene[scene::Distance] = distance;
  scene[scene::Holiday] = holiday;
  scene.from = std::max(0.0, distance - 12);
  return scene;
}

} // namespace

TEST_CASE("every location has its own things beside the road") {
  Builder builder;
  const auto kinds = [&](Biome biome) {
    builder.draw(at(biome, 300));
    return [&](PropKind kind) { return builder.things(kind); };
  };
  CHECK(kinds(Forest)(FirProp) > 30);
  CHECK(kinds(Spikes)(CrystalProp) > 30);
  CHECK(kinds(Canyon)(RockProp) > 10);
  CHECK(kinds(Wasteland)(RockProp) > 10);
  CHECK(kinds(Arches)(ColumnProp) > 5);
  kinds(Void);
  CHECK(builder.things(RingProp) > 2);
  CHECK(builder.things(RockProp) > 10);
  CHECK(builder.things(ShipProp) > 0);
  CHECK(builder.things(StationProp) > 0);
  // The ocean is only water.
  kinds(Ocean);
  CHECK(builder.frame.props.empty());
  kinds(City);
  CHECK(builder.boxes(BuildingBox) > 40);
  CHECK(builder.frame.props.empty());
}

TEST_CASE("nothing stands on the road, and there is room for everything") {
  Builder builder;
  for (int biome = Wasteland; biome <= Void; biome++) {
    for (const bool holiday : {false, true}) {
      for (double d = 0; d < 1500; d += 97) {
        builder.draw(at(static_cast<Biome>(biome), d, holiday));
        CAPTURE(biome);
        CAPTURE(d);
        // The limits of SceneRenderer.
        CHECK(builder.frame.props.size() <= 512);
        CHECK(builder.frame.boxes.size() <= 1024);
        for (const Prop& prop : builder.frame.props) {
          // The road goes through a ring.
          if (static_cast<int>(prop.shape.z) == RingProp && prop.where.x == 0) {
            CHECK(prop.shape.x - prop.shape.y > 6);
            continue;
          }
          CHECK(std::abs(prop.where.x) - prop.shape.x > (static_cast<int>(prop.shape.z) == StarProp ? 0 : kRoad - 0.4));
        }
        for (const Box& box : builder.frame.boxes) {
          if (static_cast<int>(box.along.z) < BuildingBox) continue;
          CHECK((box.across.x > kRoad || box.across.y < -kRoad));
        }
      }
    }
  }
}

TEST_CASE("a tree keeps its place while the ball rolls") {
  Builder builder;
  std::set<std::tuple<float, float>> before;
  builder.draw(at(Forest, 300));
  for (const Prop& prop : builder.frame.props) before.insert({prop.where.x, prop.where.z});
  builder.draw(at(Forest, 303));
  long same = 0;
  for (const Prop& prop : builder.frame.props) same += before.count({prop.where.x, prop.where.z});
  CHECK(same > static_cast<long>(before.size() * 8 / 10));
}

TEST_CASE("things make way for another stretch of the road") {
  for (const Biome biome : {Forest, City, Ocean, Void, Wasteland}) {
    Scene scene = at(biome, 300, true);
    scene.decks.push_back({295, 435, 5, 60, 12});
    Builder builder;
    builder.draw(scene);
    for (const Prop& prop : builder.frame.props) CHECK(prop.where.x < 5);
    for (const Box& box : builder.frame.boxes) {
      if (static_cast<int>(box.along.z) >= BuildingBox) CHECK(box.across.x < 5);
    }
  }
}

TEST_CASE("the New Year dresses the trees and lets the snow fall") {
  Builder builder;
  for (int biome = Wasteland; biome <= Void; biome++) {
    builder.draw(at(static_cast<Biome>(biome), 300));
    CHECK(builder.things(StarProp) == 0);
    CHECK_FALSE(builder.frame.snowfall);
    builder.draw(at(static_cast<Biome>(biome), 300, true));
    CHECK(builder.things(StarProp) > 2);
    CHECK(builder.things(BaubleProp) > 10);
    CHECK(builder.frame.decor.x == 1);
    CHECK(builder.frame.snowfall);
  }
  Scene calm = at(Void, 300, true);
  calm[scene::ReducedMotion] = 1;
  builder.draw(calm);
  CHECK_FALSE(builder.frame.snowfall);
}

TEST_CASE("the classic look has no other colors") {
  Builder builder;
  for (Vec4& color : builder.look.colors) color = {1, 1, 1, 1};
  builder.draw(at(Forest, 300, true));
  CHECK(builder.frame.decor.y == 0);
  for (const Prop& prop : builder.frame.props) CHECK(prop.tone.x == prop.tone.z);
  builder.draw(at(Canyon, 300, true));
  for (const Prop& prop : builder.frame.props) CHECK(prop.tone.x == prop.tone.z);
}

TEST_CASE("the cap of the toy stays on the ball") {
  Scene scene = at(City, 300, true);
  scene[scene::BallPattern] = kToyPattern;
  Builder builder;
  builder.draw(scene);
  long beads = 0;
  for (const Orb& orb : builder.frame.orbs) {
    if (static_cast<int>(orb.shape.z) != CapOrb) continue;
    beads++;
    const double away = std::hypot(orb.tone.x, orb.tone.y, orb.tone.z);
    CHECK(away > 0.78);
    CHECK(away < 1.2);
    // It is the right end of the axle.
    CHECK(orb.tone.x > 0.7);
  }
  CHECK(beads > 5);
  CHECK(sampleBallPattern(kToyPattern, 1, 0, 0, false).tint == 0);
  CHECK(sampleBallPattern(kToyPattern, -0.55, 0.6, 0.58, false).brightness > 0.5);
  double glass = 0;
  for (int i = 0; i < 100; i++) {
    glass += sampleBallPattern(kToyPattern, 0.1, std::cos(i), std::sin(i), false).tint;
  }
  CHECK(glass > 30);
}

TEST_CASE("the toy rolls like a wheel and never drives over its cap") {
  Builder builder;
  double turned = 0;
  for (int i = 0; i < 400; i++) {
    Scene scene = at(City, 300 + i * 0.3, true);
    scene[scene::BallPattern] = kToyPattern;
    scene[scene::DeltaTime] = 1.0 / 60;
    scene[scene::BallX] = 3 * std::sin(i * 0.05);
    builder.draw(scene);
    const auto& roll = builder.frame.roll;
    // The axle stays level and looks to the right.
    CHECK(roll[1].x == 0);
    CHECK(roll[0].x > 0.85);
    turned = std::max(turned, std::abs(static_cast<double>(roll[2].x)));
    // It is a turn: its rows are long as one and stand square to each other.
    CHECK(roll[0].x * roll[2].x + roll[0].y * roll[2].y + roll[0].z * roll[2].z == doctest::Approx(0).epsilon(1e-5));
  }
  CHECK(turned > 0.1);
  // A little after 61 whole turns the top has gone forward.
  Scene scene = at(City, 61 * 2 * 3.14159265 * 0.78 + 0.2, true);
  scene[scene::BallPattern] = kToyPattern;
  Builder other;
  other.draw(scene);
  const auto& roll = other.frame.roll;
  CHECK(roll[2].y == doctest::Approx(std::sin(0.2 / 0.78)).epsilon(0.01));
}

TEST_CASE("ships go on and stand still when the player wants less motion") {
  const auto ships = [](double time, bool calm) {
    Scene scene = at(Void, 300);
    scene[scene::Time] = time;
    scene[scene::ReducedMotion] = calm;
    Builder builder;
    builder.draw(scene);
    std::set<float> places;
    for (const Prop& prop : builder.frame.props) {
      if (static_cast<int>(prop.shape.z) == ShipProp) places.insert(prop.where.z);
    }
    return places;
  };
  CHECK(ships(1, false) != ships(2, false));
  CHECK(ships(1, true) == ships(2, true));
}

TEST_CASE("the greeting needs no road") {
  Scene scene;
  std::vector<double> data = scene.header;
  data[scene::Loading] = 2;
  data[scene::Holiday] = 1;
  Builder builder;
  for (const double calm : {0.0, 1.0}) {
    data[scene::ReducedMotion] = calm;
    REQUIRE(builder.build(data.data(), data.size(), builder.look, builder.frame));
    CHECK(builder.frame.world);
    CHECK(builder.things(StarProp) == 1);
    CHECK(builder.boxes(GiftBox) == 6);
    CHECK(builder.frame.ball.w > 0);
  }
  // The game goes on after it.
  builder.draw(at(Forest, 300));
  CHECK(builder.frame.decor.z == 0);
}

TEST_CASE("the void opens before its edge, and pieces of the land hang there") {
  Builder builder;
  const auto near = [&](Biome before, double distance) {
    Scene scene = at(before, distance);
    scene.biomes = {double(before), -100, 400, double(Void), 400, 700, double(Forest), 700, 5000};
    builder.draw(scene);
    return builder.frame.stars.w;
  };
  const auto debris = [&] {
    return std::count_if(builder.frame.props.begin(), builder.frame.props.end(), [](const Prop& prop) {
      return static_cast<int>(prop.shape.z) == RockProp && prop.where.w == 1 && prop.extra.z == 0;
    });
  };
  CHECK(near(Wasteland, 200) == 0);
  float before = 0;
  for (double d = 280; d < 420; d += 5) {
    const float deep = near(Wasteland, d);
    // It never jumps.
    CHECK(deep >= before);
    CHECK(deep - before < 0.12);
    before = deep;
  }
  CHECK(before == 1);
  near(Wasteland, 380);
  CHECK(debris() > 8);
  near(Ocean, 380);
  CHECK(debris() == 0);
  // The land at the other end is broken too.
  near(Ocean, 620);
  CHECK(debris() > 8);
  CHECK(near(Ocean, 740) == 0);
  for (Vec4& color : builder.look.colors) color = {1, 1, 1, 1};
  CHECK(near(Wasteland, 420) == -1);
}

TEST_CASE("the toy has its cap on the loading screen too") {
  Scene scene;
  std::vector<double> data = scene.header;
  data[scene::Loading] = 1;
  data[scene::Holiday] = 1;
  Builder builder;
  const auto caps = [&](double pattern) {
    data[scene::BallPattern] = pattern;
    REQUIRE(builder.build(data.data(), data.size(), builder.look, builder.frame));
    return std::count_if(builder.frame.orbs.begin(), builder.frame.orbs.end(), [](const Orb& orb) {
      return static_cast<int>(orb.shape.z) == CapOrb;
    });
  };
  CHECK(caps(2) == 0);
  CHECK(caps(kToyPattern) > 5);
  CHECK(builder.frame.roll[0].x > 0.8);
}
