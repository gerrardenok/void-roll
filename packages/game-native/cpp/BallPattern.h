#pragma once

namespace voidroll {

struct PatternSample {
  double brightness;
  // Share of the ball color; the rest is the world color.
  double tint;
};

// Color of the ball surface at a point on its own axes.
PatternSample sampleBallPattern(int pattern, double x, double y, double z, bool darkSecondColor);

} // namespace voidroll
