#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace voidroll {

constexpr double kPi = 3.14159265358979323846;

inline double mix(double a, double b, double t) {
  return a + (b - a) * t;
}

inline double smoothstep(double a, double b, double x) {
  const double t = std::clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3 - 2 * t);
}

inline double wrapAngle(double a) {
  return std::atan2(std::sin(a), std::cos(a));
}

// Rounds halves up, for negative numbers too.
inline double roundHalfUp(double x) {
  return std::floor(x + 0.5);
}

inline bool isOdd(double x) {
  return (static_cast<int64_t>(x) & 1) != 0;
}

inline int positiveMod(int64_t a, int b) {
  return static_cast<int>(((a % b) + b) % b);
}

// Stripes along a line, one in every period, seen through a window: from 0 to 1, how much of the
// window they cover. The first stripe is around zero.
inline double stripes(double x, double period, double width, double window) {
  const auto covered = [&](double to) {
    const double whole = std::floor(to / period);
    return whole * width + std::min(to - whole * period, width);
  };
  return (covered(x + (width + window) / 2) - covered(x + (width - window) / 2)) / window;
}

// One band along a line seen through a window: 0 outside, 1 in the middle, even when the band is
// thinner than the window. So a thin line passes from row to row and never falls between them.
inline double band(double x, double from, double to, double window) {
  const double overlap = std::min(x + window / 2, to) - std::max(x - window / 2, from);
  return std::clamp(overlap / std::min(to - from, window), 0.0, 1.0);
}

// A repeatable random value for a pair of whole numbers.
inline double hashPair(double x, double y) {
  const auto a = static_cast<uint32_t>(static_cast<int64_t>(x));
  const auto b = static_cast<uint32_t>(static_cast<int64_t>(y));
  uint32_t n = a * 374761393u + b * 668265263u;
  n = (n ^ (n >> 13)) * 1274126177u;
  return static_cast<double>(n ^ (n >> 16)) / 4294967296.0;
}

inline double noise(double x, double y) {
  const double i = std::floor(x);
  const double j = std::floor(y);
  double u = x - i;
  double v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return mix(
      mix(hashPair(i, j), hashPair(i + 1, j), u),
      mix(hashPair(i, j + 1), hashPair(i + 1, j + 1), u),
      v);
}

} // namespace voidroll
