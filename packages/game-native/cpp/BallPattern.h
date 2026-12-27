#pragma once

#include <cstdint>

namespace voidroll {

struct PatternSample {
  double brightness;
  // Share of the ball color; the rest is the world color.
  double tint;
};

// Color of the ball surface at a point on its own axes.
PatternSample sampleBallPattern(int pattern, double x, double y, double z, bool darkSecondColor);

// The toy of the New Year, the last of the patterns.
constexpr int kToyPattern = 15;

// A still ball for the menu, one cell for a character.
constexpr int kPreviewColumns = 17;
constexpr int kPreviewRows = 11;

// Writes three bytes per cell: brightness, share of the ball color, and 1 inside of the ball.
void drawBallPreview(int pattern, bool darkSecondColor, uint8_t* cells);

} // namespace voidroll
