#include "BallPattern.h"

#include "MathUtils.h"

namespace voidroll {

namespace {

// The numbers are saved in player settings, keep the order.
enum Pattern {
  Classic,
  Beach,
  Stripes,
  Checker,
  Dots,
  Swirl,
  Eye,
  Grid,
  Planet,
  Smiley,
  Firs,
  Lava,
  Night,
  Waves,
  Star,
  Toy,
};

double latitude(double y) {
  return std::asin(std::clamp(y, -1.0, 1.0));
}

PatternSample dots(double x, double y, double z) {
  const double lat = latitude(y);
  const double step = kPi / 5;
  const double row = roundHalfUp(lat / step);
  const double count = std::max(1.0, roundHalfUp(9 * std::cos(row * step)));
  const double lon = std::atan2(z, x) / (2 * kPi) * count;
  const double side = (lon - roundHalfUp(lon)) * 2 * kPi / count * std::cos(lat);
  return std::hypot(lat - row * step, side) < 0.21 ? PatternSample{1, 0} : PatternSample{0.72, 1};
}

PatternSample eye(double x, double y, double z) {
  const double q = std::abs(z);
  if (q > 0.94) return {0.06, 0};
  if (q > 0.79) return {1, 1};
  if (q > 0.755) return {0.12, 0};
  return {noise(x * 9 + 20, y * 9 + 20) > 0.74 ? 0.55 : 0.95, 0};
}

PatternSample planet(double x, double y, double z) {
  if (std::abs(y) > 0.86) return {1, 0};
  const double land = noise(x * 2.3 + 9, y * 2.3 + z * 1.9 + 20) * 0.7 +
      noise(x * 6 + 40, y * 6 + z * 5 + 40) * 0.3;
  return land > 0.52 ? PatternSample{0.65 + land * 0.5, 1} : PatternSample{0.3, 0};
}

PatternSample smiley(double x, double y, double z) {
  if (std::abs(z) < 0.25) return {0.85, 1};
  const bool isEye = std::hypot((std::abs(x) - 0.33) / 0.11, (y - 0.27) / 0.17) < 1;
  const bool isMouth = y < -0.12 && std::abs(std::hypot(x, y) - 0.52) < 0.085;
  return isEye || isMouth ? PatternSample{0.05, 0} : PatternSample{1, 1};
}

PatternSample firs(double x, double y, double z) {
  const double v = (y + 1) * 2.6;
  const double row = std::floor(v);
  const double u = std::atan2(z, x) / (kPi / 5) + row * 0.5;
  const double side = std::abs(u - std::floor(u) - 0.5) * 2;
  return side < 1 - (v - row) ? PatternSample{1, 1} : PatternSample{0.16, 1};
}

PatternSample night(double x, double y, double z) {
  const double u = std::atan2(z, x) / (kPi / 9);
  const double v = latitude(y) / (kPi / 11);
  const double a = u - std::floor(u);
  const double b = v - std::floor(v);
  const bool window = a > 0.22 && a < 0.8 && b > 0.25 && b < 0.8 &&
      hashPair(std::floor(u) + 40, std::floor(v) + 9) > 0.42;
  return window ? PatternSample{1, 0} : PatternSample{0.24, 1};
}

PatternSample star(double x, double y) {
  const double a = std::atan2(y, x) / (2 * kPi / 5);
  const double ray = std::abs(a - roundHalfUp(a)) * 2;
  return std::hypot(x, y) < 0.92 - 0.62 * ray ? PatternSample{1, 1} : PatternSample{0.22, 1};
}

// Glass with a belt of zigzags and stars of frost. It rolls on its side, so the cap is at x = 1.
PatternSample toy(double x, double y, double z) {
  const double lat = latitude(y), turn = std::atan2(z, x);
  if (lat > 1.25) return {0.95, 0};
  const double belt = std::abs(lat);
  if (belt < 0.36) {
    if (belt > 0.3) return {1, 0};
    const double u = turn / (kPi / 6);
    const double wave = (std::abs(u - roundHalfUp(u)) * 4 - 1) * 0.2;
    return std::abs(lat - wave) < 0.075 ? PatternSample{1, 0} : PatternSample{0.5, 1};
  }
  const double u = turn / (kPi / 3) + (lat > 0 ? 0 : 0.5);
  const double a = (u - roundHalfUp(u)) * kPi / 3 * std::cos(lat), b = belt - 0.78;
  const double r = std::hypot(a, b);
  const double ray = std::atan2(b, a) / (kPi / 3);
  const bool frost = r < 0.27 && std::abs(ray - roundHalfUp(ray)) * r < 0.032;
  return frost ? PatternSample{1, 0} : PatternSample{0.85, 1};
}

PatternSample motif(int pattern, double x, double y, double z) {
  switch (pattern) {
    case Beach:
      return isOdd(std::floor(std::atan2(y, z) / (kPi / 4) + 8)) ? PatternSample{1, 1}
                                                                : PatternSample{0.95, 0};
    case Stripes:
      return isOdd(std::floor((y + 1) * 3.5)) ? PatternSample{1, 1} : PatternSample{0.3, 1};
    case Checker: {
      const double cell = std::floor(std::atan2(z, x) / (kPi / 4) + 8) +
          std::floor(latitude(y) / (kPi / 6) + 4);
      return isOdd(cell) ? PatternSample{1, 1} : PatternSample{0.22, 0};
    }
    case Dots:
      return dots(x, y, z);
    case Swirl:
      return isOdd(std::floor((std::atan2(z, x) + y * 3) / (kPi / 3) + 12))
          ? PatternSample{1, 1}
          : PatternSample{0.95, 0};
    case Eye:
      return eye(x, y, z);
    case Grid: {
      const double u = std::atan2(z, x) / (kPi / 6);
      const double v = latitude(y) / (kPi / 6);
      const bool line = std::abs(u - roundHalfUp(u)) * std::sqrt(std::max(0.0, 1 - y * y)) < 0.13 ||
          std::abs(v - roundHalfUp(v)) < 0.13;
      return line ? PatternSample{1, 1} : PatternSample{0.14, 1};
    }
    case Planet:
      return planet(x, y, z);
    case Smiley:
      return smiley(x, y, z);
    case Firs:
      return firs(x, y, z);
    case Lava: {
      const double q = std::abs(noise(x * 2.6 + 9, y * 2.6 + z * 2.1 + 30) - 0.5);
      if (q < 0.055) return {1, 0};
      return q < 0.1 ? PatternSample{1, 1} : PatternSample{0.2, 1};
    }
    case Night:
      return night(x, y, z);
    case Waves:
      return std::sin(y * 10 + std::sin(std::atan2(z, x) * 3) * 1.5) > 0 ? PatternSample{1, 1}
                                                                       : PatternSample{0.95, 0};
    case Star:
      return star(x, y);
    case Toy:
      return toy(-y, x, z);
    default:
      if (std::abs(y) < 0.085 || std::abs(x) < 0.06) return {0.12, 1};
      return {x * y * z > 0 ? 1 : 0.5, 1};
  }
}

} // namespace

PatternSample sampleBallPattern(int pattern, double x, double y, double z, bool darkSecondColor) {
  const PatternSample sample = motif(pattern, x, y, z);
  // When the ball and the world share a color, the second color of the pattern turns dark.
  const bool twoColors =
      pattern == Beach || pattern == Dots || pattern == Swirl || pattern == Waves;
  if (darkSecondColor && twoColors && sample.tint == 0) return {0.2, 0};
  return sample;
}

void drawBallPreview(int pattern, bool darkSecondColor, uint8_t* cells) {
  // Patterns with a face look at the player, the others show how they wrap the ball.
  const bool face = pattern == Eye || pattern == Smiley || pattern == Star;
  const double pitch = face ? 0.12 : 0.55;
  const double turn = face ? 0.22 : 0.5;
  const auto toByte = [](double value) {
    return static_cast<uint8_t>(std::lround(std::clamp(value, 0.0, 1.0) * 255));
  };
  for (int row = 0; row < kPreviewRows; row++) {
    for (int column = 0; column < kPreviewColumns; column++, cells += 3) {
      const double u = (column - kPreviewColumns / 2) / 8.2;
      const double v = -(row - kPreviewRows / 2) / 5.2;
      const double edge = u * u + v * v;
      cells[0] = cells[1] = cells[2] = 0;
      if (edge > 1) continue;
      const double w = std::sqrt(1 - edge);
      const double y = v * std::cos(pitch) - w * std::sin(pitch);
      const double z = v * std::sin(pitch) + w * std::cos(pitch);
      const PatternSample sample = sampleBallPattern(
          pattern,
          u * std::cos(turn) + z * std::sin(turn),
          y,
          z * std::cos(turn) - u * std::sin(turn),
          darkSecondColor);
      const double light = std::clamp(-0.45 * u + 0.68 * v + 0.55 * w, 0.0, 1.0);
      cells[0] = toByte(sample.brightness * (0.62 + 0.45 * light));
      cells[1] = toByte(sample.tint);
      cells[2] = 1;
    }
  }
}

} // namespace voidroll
