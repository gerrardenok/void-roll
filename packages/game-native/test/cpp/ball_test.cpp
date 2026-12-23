#include <doctest.h>

#include <array>
#include <cmath>
#include <set>
#include <utility>

#include "BallPattern.h"
#include "Scene.h"

using namespace voidroll;

namespace {

constexpr int kPatterns = 15;
constexpr int kNight = 12;

/** All colors of a pattern over the whole ball. */
std::set<std::pair<int, int>> colorsOf(int pattern, bool dark = false) {
  std::set<std::pair<int, int>> colors;
  for (double lat = -1.55; lat < 1.56; lat += 0.05) {
    for (double lon = -3.14; lon < 3.14; lon += 0.05) {
      const auto [light, tint] = sampleBallPattern(
          pattern, std::cos(lat) * std::cos(lon), std::sin(lat), std::cos(lat) * std::sin(lon), dark);
      CHECK(light >= 0);
      CHECK(light <= 1.2);
      colors.emplace(std::lround(light * 100), std::lround(tint * 100));
    }
  }
  return colors;
}

using Preview = std::array<uint8_t, kPreviewColumns * kPreviewRows * 3 + 1>;

Preview previewOf(int pattern, bool dark = false) {
  Preview cells;
  cells.fill(7);
  drawBallPreview(pattern, dark, cells.data());
  return cells;
}

} // namespace

TEST_CASE("every pattern has at least two colors and is unlike the others") {
  std::set<Preview> pictures;
  for (int pattern = 0; pattern < kPatterns; pattern++) {
    CAPTURE(pattern);
    CHECK(colorsOf(pattern).size() >= 2);
    pictures.insert(previewOf(pattern));
  }
  CHECK(pictures.size() == kPatterns);
}

TEST_CASE("an unknown pattern looks like the first one") {
  CHECK(previewOf(99) == previewOf(0));
}

TEST_CASE("the second color turns dark only where it would be lost") {
  for (int pattern = 0; pattern < kPatterns; pattern++) {
    CAPTURE(pattern);
    const bool twoColors = pattern == 1 || pattern == 4 || pattern == 5 || pattern == 13;
    CHECK((colorsOf(pattern) != colorsOf(pattern, true)) == twoColors);
  }
}

TEST_CASE("known points of the patterns") {
  // The pupil, the iris, its border and the white of the eye.
  CHECK(sampleBallPattern(6, 0, 0, 1, false).brightness == doctest::Approx(0.06));
  CHECK(sampleBallPattern(6, 0.5, 0, 0.85, false).tint == 1);
  CHECK(sampleBallPattern(6, 0.64, 0, 0.77, false).brightness == doctest::Approx(0.12));
  CHECK(sampleBallPattern(6, 1, 0, 0, false).brightness > 0.5);
  // An eye, the mouth and the cheek of the smiley.
  CHECK(sampleBallPattern(9, 0.33, 0.27, 0.9, false).tint == 0);
  CHECK(sampleBallPattern(9, 0, -0.52, 0.85, false).tint == 0);
  CHECK(sampleBallPattern(9, 0, 0, 1, false).tint == 1);
  // Some windows of the city at night are lit, some are not.
  CHECK(colorsOf(kNight) == std::set<std::pair<int, int>>{{100, 0}, {24, 100}});
}

TEST_CASE("the preview is a disc that fills its buffer exactly") {
  const Preview cells = previewOf(0);
  CHECK(cells[2] == 0);
  CHECK(cells[(kPreviewRows / 2 * kPreviewColumns + kPreviewColumns / 2) * 3 + 2] == 1);
  CHECK(cells.back() == 7);
}

TEST_CASE("the ball on the screen") {
  test::Screen screen;
  test::Scene scene;
  REQUIRE(screen.draw(scene));
  const int size = screen.ball();
  CHECK(size > 100);

  SUBCASE("is hidden after a crash into a wall") {
    scene[scene::Crashed] = 1;
    screen.draw(scene);
    CHECK(screen.ball() == 0);
  }
  SUBCASE("gets darker while it falls") {
    const auto brightest = [&] {
      int light = 0;
      for (const auto& cell : screen.cells()) light = std::max(light, cell.isBall() ? cell.light : 0);
      return light;
    };
    const int before = brightest();
    scene[scene::Crashed] = scene[scene::Falling] = 1;
    scene[scene::BallHeight] = -5;
    screen.draw(scene);
    CHECK(screen.ball() > 0);
    CHECK(brightest() < before);
  }
  SUBCASE("rises with a jump") {
    const double row = screen.ballRow();
    scene[scene::BallHeight] = 2;
    screen.draw(scene);
    CHECK(screen.ballRow() < row);
  }
  SUBCASE("turns") {
    const auto before = screen.grid;
    // A quarter of a turn forward.
    for (int i = 0; i < 9; i++) scene.header[scene::Roll + static_cast<size_t>(i)] = 0;
    scene.header[scene::Roll] = scene.header[scene::Roll + 5] = 1;
    scene.header[scene::Roll + 7] = -1;
    scene[scene::BallPattern] = 9;
    screen.draw(scene);
    CHECK(screen.grid != before);
  }
}
