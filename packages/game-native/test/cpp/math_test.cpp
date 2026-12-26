#include <doctest.h>

#include "Glyphs.h"
#include "MathUtils.h"

using namespace voidroll;

TEST_CASE("whole numbers below zero") {
  CHECK(roundHalfUp(2.5) == 3);
  CHECK(roundHalfUp(-2.5) == -2);
  CHECK(isOdd(-3));
  CHECK_FALSE(isOdd(-4));
  CHECK(positiveMod(-1, 12) == 11);
  CHECK(positiveMod(25, 12) == 1);
}

TEST_CASE("smooth steps and mixing") {
  CHECK(mix(2, 6, 0.25) == doctest::Approx(3));
  CHECK(smoothstep(10, 20, 5) == 0);
  CHECK(smoothstep(10, 20, 15) == doctest::Approx(0.5));
  CHECK(smoothstep(10, 20, 25) == 1);
}

TEST_CASE("angles stay within half a turn") {
  CHECK(wrapAngle(kPi + 0.1) == doctest::Approx(-kPi + 0.1));
  CHECK(wrapAngle(-3 * kPi / 2) == doctest::Approx(kPi / 2));
}

TEST_CASE("the hash is repeatable") {
  // The scenery would change with other values.
  CHECK(hashPair(0, 0) == 0);
  CHECK(hashPair(1, 2) == doctest::Approx(0.88308569020591676).epsilon(1e-12));
  CHECK(hashPair(-7, 40) == doctest::Approx(0.011941250413656235).epsilon(1e-12));
}

TEST_CASE("noise joins the hashes smoothly") {
  CHECK(noise(3, -5) == doctest::Approx(hashPair(3, -5)));
  for (double x = -4; x < 4; x += 0.37) {
    const double value = noise(x, x * 1.7);
    CHECK(value >= 0);
    CHECK(value <= 1);
    CHECK(noise(x + 1e-6, x * 1.7) == doctest::Approx(value).epsilon(1e-3));
  }
}

TEST_CASE("glyphs are found by their character") {
  CHECK(kGlyphCount == 55);
  CHECK(kGlyphs[gHash] == '#');
  // The high bit of a cell marks a glyph that was chosen on purpose.
  CHECK(kGlyphCount < 0x80);
}

TEST_CASE("stripes are smeared over a window") {
  CHECK(stripes(0, 3, 0.2, 0.01) == doctest::Approx(1));
  CHECK(stripes(6.05, 3, 0.2, 0.01) == doctest::Approx(1));
  CHECK(stripes(1.5, 3, 0.2, 0.01) == 0);
  // A window wider than the stripe sees all of it, but weaker.
  CHECK(stripes(0.2, 3, 0.2, 1) == doctest::Approx(0.2));
  CHECK(stripes(-3.2, 3, 0.2, 1) == doctest::Approx(0.2));
  // A window of whole periods sees the same everywhere.
  CHECK(stripes(0.7, 2, 1, 4) == doctest::Approx(0.5));
  CHECK(stripes(1.9, 2, 1, 4) == doctest::Approx(0.5));
}

TEST_CASE("a band thinner than the window is still seen in full") {
  CHECK(band(10, 9.9, 10.1, 2) == doctest::Approx(1));
  CHECK(band(11, 9.9, 10.1, 2) == doctest::Approx(0.5));
  CHECK(band(12, 9.9, 10.1, 2) == 0);
  CHECK(band(10, 5, 15, 2) == doctest::Approx(1));
}
