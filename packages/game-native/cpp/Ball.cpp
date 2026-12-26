#include "AsciiRenderer.h"

#include <algorithm>
#include <cmath>

#include "BallPattern.h"
#include "MathUtils.h"
#include "SceneLayout.h"

namespace voidroll {

namespace {

void rotate(std::array<double, 9>& m, double forward, double sideways) {
  const double c = std::cos(forward), s = std::sin(forward);
  const double e = std::cos(sideways), f = std::sin(sideways);
  for (size_t i = 0; i < 3; i++) {
    const double x = m[i], y = m[3 + i], z = m[6 + i];
    const double y1 = y * c - z * s;
    m[i] = x * e + y1 * f;
    m[3 + i] = y1 * e - x * f;
    m[6 + i] = y * s + z * c;
  }
}

} // namespace

void AsciiRenderer::drawBall(double centerX, double centerY, double radius, double dim) {
  const double* m = header_[scene::Loading] != 0 ? loadingRoll_.data() : header_ + scene::Roll;
  const int pattern = static_cast<int>(header_[scene::BallPattern]);
  const bool dark = header_[scene::DarkSecondColor] != 0;
  const int rowTo = std::min(rows_ - 1, static_cast<int>(std::floor((centerY + radius) / cellHeight_)));
  const int colTo = std::min(columns_ - 1, static_cast<int>(std::floor((centerX + radius) / cellWidth_)));
  const int rowFrom = std::max(0, static_cast<int>(std::floor((centerY - radius) / cellHeight_)));
  const int colFrom = std::max(0, static_cast<int>(std::floor((centerX - radius) / cellWidth_)));
  for (int r = rowFrom; r <= rowTo; r++) {
    for (int c = colFrom; c <= colTo; c++) {
      const double x = ((c + 0.5) * cellWidth_ - centerX) / radius;
      const double y = -((r + 0.5) * cellHeight_ - centerY) / radius;
      const double q = x * x + y * y;
      if (q > 1.42) continue;
      const size_t index = cellAt(c, r);
      if (q > 1.03) {
        // A dark outline separates the ball from the road, it darkens what is behind.
        material_ = grid_[index * 4 + 3];
        put(index, 0.015, 0, 0);
        continue;
      }
      paint(Part::Ball);
      const double z = std::sqrt(std::max(0.0, 1 - q));
      const PatternSample sample = sampleBallPattern(
          pattern,
          m[0] * x + m[3] * y - m[6] * z,
          m[1] * x + m[4] * y - m[7] * z,
          m[2] * x + m[5] * y - m[8] * z,
          dark);
      const double diffuse = std::clamp(-0.45 * x + 0.68 * y + 0.55 * z, 0.0, 1.0);
      const double half = std::clamp(-0.27 * x + 0.42 * y + 0.87 * z, 0.0, 1.0);
      const double shine = std::pow(half, 26) * 0.9;
      const double rim = (1 - z) * (1 - z) * (1 - z) * 0.35;
      const double b = sample.brightness;
      const double light = b * (0.24 + 0.86 * diffuse) + std::max(0.0, -y) * 0.14 * b + shine + rim;
      put(index, light * dim, -sample.tint * (1 - std::min(1.0, shine)), 0);
    }
  }
}

// The points around the ball get darker towards it, like its outline of characters.
void AsciiRenderer::shadeAroundBall(double centerX, double centerY, double radius) {
  constexpr double kReach = 1.2;
  const auto first = [&](double middle, double size) {
    return std::max(0, static_cast<int>(std::floor((middle - radius * kReach) / size)));
  };
  const auto last = [&](double middle, double size, int count) {
    return std::min(count - 1, static_cast<int>(std::floor((middle + radius * kReach) / size)));
  };
  for (int r = first(centerY, cellHeight_); r <= last(centerY, cellHeight_, rows_); r++) {
    for (int c = first(centerX, cellWidth_); c <= last(centerX, cellWidth_, columns_); c++) {
      const double distance =
          std::hypot((c + 0.5) * cellWidth_ - centerX, (r + 0.5) * cellHeight_ - centerY) / radius;
      uint8_t& light = grid_[cellAt(c, r) * 4 + 1];
      light = static_cast<uint8_t>(std::max(1.0, light * smoothstep(1.04, kReach, distance)));
    }
  }
}

void AsciiRenderer::rollLoadingBall(double dt) {
  progress_ += (header_[scene::Progress] - progress_) * std::min(1.0, dt * 9);
  if (!calm_) rotate(loadingRoll_, dt * 1.5, dt * 0.35);
}

AsciiRenderer::SkyView AsciiRenderer::drawLoading() {
  const double dt = header_[scene::DeltaTime];
  const double width = columns_ * cellWidth_, height = rows_ * cellHeight_;
  focal_ = width * 0.74;
  planetRadius_ = 1e-4;
  planetElevation_ = 0.3;
  voidAhead_ = false;
  biome_ = 0;
  rollLoadingBall(dt);
  const double x = width / 2, y = height * 0.46;
  const double radius = std::min(width * 0.25, height * 0.2);
  const SkyView sky{x, height * 0.8, 0, calm_ ? 0 : time_ * 0.01};
  drawSky(sky);
  drawLoadingRing(x, y, radius, false);
  drawBall(x, y, radius, 1);
  drawLoadingRing(x, y, radius, true);
  return sky;
}

// The ring around the ball is the progress bar: a tilted ellipse that always fits the screen.
void AsciiRenderer::drawLoadingRing(double x, double y, double radius, bool front) {
  paint(Part::Particle);
  for (int n = 0; n < 420; n++) {
    const double share = n / 420.0;
    const double angle = share * 2 * kPi - kPi / 2;
    const double sn = std::sin(angle), cs = std::cos(angle);
    if ((sn > 0) != front) continue;
    for (int w = 0; w < 3; w++) {
      const double q = radius * (1.5 + w * 0.11);
      const int c = static_cast<int>((x + cs * q) / cellWidth_);
      const int r = static_cast<int>((y + sn * q * 0.3 - cs * q * 0.2) / cellHeight_);
      const bool done = share <= progress_;
      put(cellAt(c, r),
          done ? 0.75 + 0.25 * sn : 0.16, done ? 1 : 0, 0);
    }
  }
}

} // namespace voidroll
