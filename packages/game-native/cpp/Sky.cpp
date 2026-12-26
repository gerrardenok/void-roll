#include "AsciiRenderer.h"

#include <algorithm>
#include <cmath>

#include "Glyphs.h"
#include "MathUtils.h"
#include "SceneLayout.h"

namespace voidroll {

void AsciiRenderer::drawSky() {
  for (int c = 0; c < columns_; c++) {
    const double px = (c + 0.5) * cellWidth_ - centerX_;
    const double tilt = horizon_ + cameraRoll_ * px;
    const double angle = px / focal_ + yaw_ + turn_ * 0.4;
    for (int r = 0; r < rows_; r++) {
      const size_t index = cellAt(c, r);
      if (filled(index)) continue;
      const Cell cell = skyAt(angle, (tilt - (r + 0.5) * cellHeight_) / focal_);
      // Stars are points of light, the sky around them stays dark.
      paint(cell.glyph != 0 ? Part::Particle : Part::Sky);
      put(index, cell.brightness, 0, cell.glyph);
    }
  }
}

AsciiRenderer::Cell AsciiRenderer::skyAt(double angle, double elevation) const {
  const double falloff =
      voidAhead_ ? std::abs(elevation) * (elevation < 0 ? 9 : 6) : std::max(0.0, elevation) * 6;
  double light = 0.17 * std::exp(-falloff);
  int glyph = 0;
  const double i = std::floor(angle * focal_ / cellWidth_);
  const double j = std::floor(elevation * focal_ / cellHeight_);
  const double star = hashPair(i, j);
  if (star > 0.991) {
    const double size = 0.35 + 0.65 * hashPair(j, i);
    light = std::max(light, size * (calm_ ? 1 : 0.75 + 0.25 * std::sin(time_ * 2 + star * 900)));
    glyph = size > 0.85 ? gStar : size > 0.6 ? gPlus : gDot;
  }
  const double nebula = noise(angle * 3.1 + elevation * 2, elevation * 5 - angle) *
      noise(angle * 9, elevation * 13);
  light += std::max(0.0, nebula - 0.27) * 0.45;

  struct Planet {
    double angle, radius, elevation;
  };
  static constexpr Planet planets[] = {{0.16, 1, 1}, {2.4, 0.55, 1.15}, {4.5, 0.75, 0.9}};
  for (int k = 0; k < 3; k++) {
    const double a = wrapAngle(angle - planets[k].angle);
    const double radius = planetRadius_ * planets[k].radius;
    const double b = elevation - planetElevation_ * planets[k].elevation;
    const double rr = (a * a + b * b) / (radius * radius);
    if (rr < 1) {
      const double x = a / radius, y = b / radius, z = std::sqrt(1 - rr);
      const double lit = std::clamp(x * -0.55 + y * 0.6 + z * 0.42, 0.0, 1.0);
      double texture;
      if (k == 1) {
        texture = 0.7 + 0.3 * std::sin(y * 17 + noise(x * 2 + 3, y * 5) * 4);
      } else {
        texture = 0.62 + 0.5 * noise(x * 4 / (z + 0.35) + 8 + k * 9, y * 4 / (z + 0.35) + 3);
        if (noise(x * 8 + 30, y * 8) > 0.72) texture *= 0.55;
      }
      light = 0.02 + lit * texture * 0.72;
      glyph = 0;
    }
    if (k == 1) {
      const double e = std::hypot(a + b * 0.35, b * 3.6) / radius;
      if (e > 1.35 && e < 2.1 && (rr >= 1 || b < 0)) {
        const double wave = std::sin(e * 24);
        light = 0.35 + 0.4 * wave * wave;
        glyph = 0;
      }
    }
  }
  return {light, 0, glyph};
}

} // namespace voidroll
