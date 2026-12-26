#include "AsciiRenderer.h"

#include <algorithm>
#include <cmath>

#include "Glyphs.h"
#include "MathUtils.h"
#include "SceneLayout.h"

namespace voidroll {

namespace {

struct Planet {
  double angle, radius, elevation;
};
constexpr std::array<Planet, 3> kPlanets{{{0.16, 1, 1}, {2.4, 0.55, 1.15}, {4.5, 0.75, 0.9}}};
constexpr double kNoHaze = -1;

} // namespace

void AsciiRenderer::drawSky(const SkyView& view) {
  for (int c = 0; c < columns_; c++) {
    const double px = (c + 0.5) * cellWidth_ - view.centerX;
    const double tilt = view.horizon + view.roll * px;
    const double angle = px / focal_ + view.turn;
    const PlanetAngles planets = planetAngles(angle);
    for (int r = 0; r < rows_; r++) {
      const size_t index = cellAt(c, r);
      if (filled(index)) continue;
      const Cell cell = skyAt(angle, planets, (tilt - (r + 0.5) * cellHeight_) / focal_);
      // Stars are points of light, the sky around them stays dark.
      paint(cell.glyph != 0 ? Part::Particle : Part::Sky);
      put(index, cell.brightness, 0, cell.glyph);
    }
  }
}

// The haze is soft, so it is counted once for a character and blended between them. The planets
// have edges and need every point. Stars are characters and are not here.
void AsciiRenderer::drawSkyDetail(const SkyView& view) {
  const auto columns = static_cast<size_t>(cellColumns_);
  haze_.assign(columns * static_cast<size_t>(cellRows_), kNoHaze);
  const auto hazeOf = [&](int c, int r) {
    double& value = haze_[static_cast<size_t>(r) * columns + static_cast<size_t>(c)];
    if (value == kNoHaze) {
      const double px = (c + 0.5) * fullCellWidth_ - view.centerX;
      const double y = view.horizon + view.roll * px - (r + 0.5) * fullCellHeight_;
      value = haze(px / focal_ + view.turn, y / focal_);
    }
    return value;
  };
  depth_ = 255;
  paint(Part::Sky);
  for (int c = 0; c < columns_; c++) {
    const double px = (c + 0.5) * cellWidth_ - view.centerX;
    const double tilt = view.horizon + view.roll * px;
    const PlanetAngles planets = planetAngles(px / focal_ + view.turn);
    const double x = std::clamp((c + 0.5) / kDetail - 0.5, 0.0, cellColumns_ - 1.0);
    const int left = static_cast<int>(x);
    const int right = std::min(left + 1, cellColumns_ - 1);
    // The haze over and under a point, already blended across.
    int blended = -1;
    double over = 0, under = 0;
    for (int r = 0; r < rows_; r++) {
      const size_t index = cellAt(c, r);
      if (filled(index)) continue;
      double light = 0;
      if (!planetAt(planets, (tilt - (r + 0.5) * cellHeight_) / focal_, light)) {
        const double y = std::clamp((r + 0.5) / kDetail - 0.5, 0.0, cellRows_ - 1.0);
        const int above = static_cast<int>(y);
        if (above != blended) {
          const int below = std::min(above + 1, cellRows_ - 1);
          over = mix(hazeOf(left, above), hazeOf(right, above), x - left);
          under = mix(hazeOf(left, below), hazeOf(right, below), x - left);
          blended = above;
        }
        light = mix(over, under, y - above);
      }
      put(index, light, 0, 0);
    }
  }
}

double AsciiRenderer::haze(double angle, double elevation) const {
  const double falloff =
      voidAhead_ ? std::abs(elevation) * (elevation < 0 ? 9 : 6) : std::max(0.0, elevation) * 6;
  const double nebula = noise(angle * 3.1 + elevation * 2, elevation * 5 - angle) *
      noise(angle * 9, elevation * 13);
  return 0.17 * std::exp(-falloff) + std::max(0.0, nebula - 0.27) * 0.45;
}

AsciiRenderer::PlanetAngles AsciiRenderer::planetAngles(double angle) const {
  PlanetAngles angles{};
  for (size_t k = 0; k < angles.size(); k++) angles[k] = wrapAngle(angle - kPlanets[k].angle);
  return angles;
}

bool AsciiRenderer::planetAt(
    const PlanetAngles& angles, double elevation, double& light) const {
  bool found = false;
  for (size_t k = 0; k < angles.size(); k++) {
    const double a = angles[k];
    const double radius = planetRadius_ * kPlanets[k].radius;
    // The ring of the second one reaches twice as far.
    if (std::abs(a) > radius * 2.2) continue;
    const double b = elevation - planetElevation_ * kPlanets[k].elevation;
    if (std::abs(b) > radius) continue;
    const double rr = (a * a + b * b) / (radius * radius);
    if (rr < 1) {
      const double x = a / radius, y = b / radius, z = std::sqrt(1 - rr);
      const double lit = std::clamp(x * -0.55 + y * 0.6 + z * 0.42, 0.0, 1.0);
      double texture;
      if (k == 1) {
        texture = 0.7 + 0.3 * std::sin(y * 17 + noise(x * 2 + 3, y * 5) * 4);
      } else {
        const double shift = 8 + static_cast<double>(k) * 9;
        texture = 0.62 + 0.5 * noise(x * 4 / (z + 0.35) + shift, y * 4 / (z + 0.35) + 3);
        if (noise(x * 8 + 30, y * 8) > 0.72) texture *= 0.55;
      }
      light = 0.02 + lit * texture * 0.72;
      found = true;
    }
    if (k == 1) {
      const double e = std::hypot(a + b * 0.35, b * 3.6) / radius;
      if (e > 1.35 && e < 2.1 && (rr >= 1 || b < 0)) {
        const double wave = std::sin(e * 24);
        light = 0.35 + 0.4 * wave * wave;
        found = true;
      }
    }
  }
  return found;
}

AsciiRenderer::Cell AsciiRenderer::skyAt(
    double angle, const PlanetAngles& planets, double elevation) const {
  double light = 0;
  if (planetAt(planets, elevation, light)) return {light, 0, 0};
  light = haze(angle, elevation);
  const double i = std::floor(angle * focal_ / cellWidth_);
  const double j = std::floor(elevation * focal_ / cellHeight_);
  const double star = hashPair(i, j);
  if (star <= 0.991) return {light, 0, 0};
  const double size = 0.35 + 0.65 * hashPair(j, i);
  light = std::max(light, size * (calm_ ? 1 : 0.75 + 0.25 * std::sin(time_ * 2 + star * 900)));
  return {light, 0, size > 0.85 ? gStar : size > 0.6 ? gPlus : gDot};
}

} // namespace voidroll
