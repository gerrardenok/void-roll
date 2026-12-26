#include "AsciiRenderer.h"

#include <algorithm>
#include <cmath>

#include "Glyphs.h"
#include "MathUtils.h"
#include "SceneLayout.h"

namespace voidroll {

namespace {

constexpr double kNoLand = -400;

} // namespace

double AsciiRenderer::sceneryAt(double u, double s) const {
  const double e = std::abs(u) - 4.4;
  const double side = u < 0 ? -1 : 1;
  switch (biome_) {
    case Canyon: {
      const double n = noise(u * 0.16 + 9, s * 0.06);
      const double wall = 13 + noise(u * 0.1, s * 0.035) * 13;
      return -9 + biomeShare_ * smoothstep(1.5, 7 + n * 5, e) * wall + n * 1.5;
    }
    case City: {
      const double cx = std::floor((e - 1) / 7), cz = std::floor(s / 9);
      if (e < 1 || (e - 1) - cx * 7 > 5 || s - cz * 9 > 6.5) return -10;
      const double q = hashPair(cx * side + side * 50, cz);
      return -10 + biomeShare_ * (q < 0.2 ? 2 : 6 + q * q * 22 + cx * 2.5);
    }
    case Spikes: {
      const double cx = std::floor(u / 7), cz = std::floor(s / 7);
      const double q = hashPair(cx, cz);
      const double px = (cx + 0.3 + q * 0.4) * 7;
      const double pz = (cz + 0.3 + hashPair(cz, cx) * 0.4) * 7;
      const double spike = (9 + q * 17) * (1 - std::hypot(u - px, s - pz) / (1.4 + q * 1.4));
      return -9 + noise(u * 0.2, s * 0.2) * 2 + biomeShare_ * std::max(0.0, spike);
    }
    case Void: {
      // Nothing but stars; a rare dark tower rises from below.
      const double cx = std::floor(u / 16), cz = std::floor(s / 18);
      const double q = hashPair(cx + 31, cz + 5);
      if (q > 0.2 || e < 5) return kNoLand;
      const bool tower =
          std::abs(u - (cx + 0.5) * 16) < 1.5 && std::abs(s - (cz + 0.5) * 18) < 1.5;
      return tower ? -1 + q * 70 : kNoLand;
    }
    case Forest: {
      const double cx = std::floor(u / 7), cz = std::floor(s / 8);
      const double q = hashPair(cx + 7, cz);
      const double base = -3.2 + noise(u * 0.12, s * 0.09) * 1.8;
      if (q < 0.22 || e < 2.5) return base;
      const double px = (cx + 0.35 + hashPair(cz, cx) * 0.3) * 7;
      const double pz = (cz + 0.35 + q * 0.3) * 8;
      const double distance = std::hypot(u - px, s - pz);
      const double radius = 1.7 + q;
      if (distance > radius) return base;
      return base + biomeShare_ * (8 + q * 9) * (0.16 + 0.84 * (1 - distance / radius));
    }
    case Ocean:
      return -4.4 +
          biomeShare_ *
          (std::sin(u * 0.27 + waterTime_ * 1.1) * 0.9 +
           std::sin(s * 0.26 - waterTime_ * 1.6 + u * 0.12) * 1.5 +
           std::sin(s * 0.71 + u * 0.5 + waterTime_ * 2.1) * 0.3);
    default:
      return -7.5 + noise(u * 0.11, s * 0.07) * 6.5 + noise(u * 0.37, s * 0.29) * 1.4 +
          biomeShare_ * std::min(9.0, e * 0.12);
  }
}

AsciiRenderer::Cell AsciiRenderer::surface(
    const Slice& slice, const Ground& ground, double u, double leftHeight) const {
  const double side = std::abs(u);
  if (side <= kRoadHalf) {
    if (ground.height < -1) return {0, 0, 0};
    if (ground.height > 0.02) return {0.5, 0.75, gHash};
    return roadSurface(slice, u);
  }
  if (side < edge_) {
    // White and raised is a solid rail, colored and flat is an open edge.
    const bool on = positiveMod(slice.metre >> 1, 2) == 1;
    // The character stays the same along the edge: stripes this bright flash at speed.
    int glyph = railNow_ ? gHash : gMark;
    if (std::abs(slice.curvature) > 0.009) glyph = slice.curvature > 0 ? gRight : gLeft;
    return {on ? 0.9 : mix(0.68, 0.9, fast_), railNow_ ? 0.0 : 1.0, glyph};
  }
  if (ground.deck == 2) return {0.7, 0, gBar};
  if (ground.deck == 1) return {0.26 + 0.14 * slice.crossLine, 0, gEquals};
  return land(slice, ground, u, leftHeight);
}

AsciiRenderer::Cell AsciiRenderer::roadSurface(const Slice& slice, double u) const {
  const double d = header_[scene::Distance];
  const double s = slice.s;
  const double side = std::abs(u);
  const double line = std::max(0.055, slice.cellWidth * 0.55);
  Cell cell{};
  cell.brightness = 0.06 + 0.04 * slice.wideBand * (1 - fast_) +
      slice.pool * (1 - side / 5) * (firstPerson_ ? 0.6 : 0.45);
  cell.brightness += 0.17 * slice.crossLine;
  if (slice.crossLine > 0.3) cell.glyph = gDash;
  // Lines along the road have soft sides, or their steps would crawl.
  const auto lineAt = [&](double middle) {
    return std::clamp((line - std::abs(side - middle)) / slice.cellWidth + 0.5, 0.0, 1.0);
  };
  const double lane = lineAt(2) * (1 - smoothstep(45, 60, slice.z));
  const double dash = lineAt(0) * stripes(s - 3.5, 12, 7, slice.smear);
  cell.brightness += 0.26 * lane + 0.5 * dash;
  if (std::max(lane, dash) > 0.5) cell.glyph = gBar;
  for (const Obstacle* mark : marks_) {
    const Obstacle& o = *mark;
    const bool along = s >= o.liveZ && s <= o.liveZ + o.length;
    if (o.type == Trapdoor && along) {
      cell = {0.42, 0.8, isOdd(std::floor(u * 2 + s * 2)) ? gHash : gDash};
    } else if (
        o.type == Riser && o.height < 0.1 && s >= o.liveZ &&
        s <= o.liveZ + std::max(o.length, slice.dz)) {
      cell = {0.6, 1, gEquals};
    }
    if (!o.isPit() || (o.type == Trapdoor && o.right - o.left <= 0.3)) continue;
    if (s > o.liveZ - 0.45 && s < o.liveZ && u > o.left - 0.1 && u < o.right + 0.1) {
      cell = {1, 1, gEquals};
    } else if (along && (std::abs(u - o.left) < 0.2 || std::abs(u - o.right) < 0.2)) {
      cell = {0.95, 1, gBar};
    }
  }
  // Arrows show where to jump.
  if (slice.arrows && side < 3.6 && slice.z < 60) {
    // At speed the stripes melt into one glowing field.
    const double glow = mix(stripes(s, 2, 1, std::min(2.0, slice.smear)), 0.6, fast_);
    cell = {mix(cell.brightness, 0.95, glow), glow, glow > 0.5 ? gJump : 0};
  }
  for (const Obstacle* o : shadows_) {
    if (u > o->left - 0.1 && u < o->right + 0.1) {
      cell.brightness *= std::max(0.0, 0.25 + 0.32 * (o->z - s));
    }
  }
  const double jump = header_[scene::BallHeight];
  if (!firstPerson_ && jump > -0.1) {
    const double dx = u - header_[scene::BallX];
    const double q = (dx * dx + (s - d) * (s - d)) / (0.62 + jump * 0.5);
    if (q < 1.5) cell.brightness *= mix(0.12 + jump * 0.18, 1, std::min(1.0, q / 1.5));
  }
  return cell;
}

AsciiRenderer::Cell AsciiRenderer::land(
    const Slice& slice, const Ground& ground, double u, double leftHeight) const {
  const double h = ground.height;
  const double slope = (leftHeight - h) / slice.cellWidth;
  const double shade = slope / (1 + std::abs(slope));
  double light = 0.3 - 0.24 * shade;
  if (biome_ == City && h < -9.5) light = 0.05 + 0.07 * slice.crossLine * (1 - fast_);
  else light += (noise(u * 0.3, slice.s * 0.22) - 0.5) * 0.2;
  light *= 0.95;
  if (gate_ || (arch_ && h == 6.4)) light = 0.8;
  if (biome_ == Forest) {
    light = h > -0.9 ? 0.42 - 0.34 * shade : 0.07 + 0.06 * noise(u * 0.4, slice.s * 0.25);
  }
  if (biome_ == Ocean) light = h > -2.7 ? 0.85 : light * 0.7 + (h + 7) * 0.05;
  return {light * 0.72, 0, 0};
}

bool AsciiRenderer::face(
    const Slice& slice, const Ground& ground, double u, double wallY, Cell& cell) const {
  const double side = std::abs(u);
  const double h = ground.height;
  const double s = slice.s;
  // In the void the road is a thin ribbon with stars under it.
  if (biome_ == Void && side < edge_ && wallY < -1.1) return false;

  if (side <= kRoadHalf) {
    if (h > 0.02 && ground.obstacleType == Boulder) {
      const double grain = noise(u * 3 + 7, wallY * 3 + header_[scene::Distance] * 1.8) - 0.5;
      cell = {0.5 + 0.5 * std::clamp(wallY / 1.5, 0.0, 1.0) + 0.5 * grain, 0.9, 0};
    } else if (h > 0.02) {
      const double stripe = (u + wallY * 1.1) * 1.15;
      const bool bright = stripe - std::floor(stripe) < 0.5;
      const bool rim = wallY > h - 0.16;
      // Soft stripes: strong ones flicker when the wall comes closer.
      cell.brightness = rim || bright ? 1 : mix(0.62, 0.78, fast_);
      cell.tint = rim || bright ? 1 : mix(0.85, 0.95, fast_);
      cell.glyph = rim ? gEquals : bright ? gSlash : 0;
      if (wallY < 0.12) cell.brightness *= 0.4;
    } else {
      const bool rim = wallY > -0.25;
      cell.brightness = rim ? 0.9 : 0.42 * std::exp(wallY * 0.55);
      cell.glyph = rim ? gEquals : gBar;
    }
    return true;
  }
  if (side < edge_) {
    cell.glyph = 0;
    cell.brightness = wallY < 0 ? 0.12 : cell.brightness * 0.8;
    if (wallY < 0) cell.tint = 0;
    return true;
  }
  if (ground.deck != 0) {
    const double depth = h - wallY;
    if (ground.deck == 2) cell = {0.55, cell.tint, gBar};
    else if (depth < 1.1) cell = {depth < 0.3 ? 0.95 : 0.6, cell.tint, gHash};
    else cell = {std::abs(u / 7 - roundHalfUp(u / 7)) < 0.09 ? 0.34 : 0.03, cell.tint, gBar};
    return true;
  }
  switch (biome_) {
    case City: {
      const double floorNumber = std::floor(wallY * 2.2);
      // Long windows along the road: short ones would flash by, each in its own frame.
      const double window = std::floor(u * 2.1) + std::floor(s * 0.7);
      const double lamp =
          hashPair(window * 7 + floorNumber, std::floor(s / 9) * 31 + (u < 0 ? 5 : 0));
      const bool roof = wallY > h - 0.35;
      const bool on = lamp > 0.72 && isOdd(floorNumber) && isOdd(window);
      const double wall = 0.06 + 0.05 * (std::sin(u * 9) * 0.5 + 0.5);
      cell.brightness = roof ? 0.7 : on ? mix(0.34 + lamp * 0.26, 0.3, fast_) : wall;
      cell.glyph = roof ? gEquals : 0;
      break;
    }
    case Void: {
      const bool roof = h - wallY < 0.5;
      const bool ring = positiveMod(static_cast<int64_t>(std::floor(wallY * 1.4)), 5) == 0;
      cell.brightness = roof ? 0.95 : ring ? 0.42 : 0.05;
      cell.glyph = roof ? gEquals : gHash;
      break;
    }
    case Forest: {
      const double skirt = wallY / 1.5 - std::floor(wallY / 1.5);
      const bool tree = h > -0.9;
      cell.brightness = tree ? cell.brightness * (0.35 + 0.95 * (1 - skirt)) : 0.06;
      cell.glyph = tree && skirt < 0.28 ? gJump : 0;
      break;
    }
    case Canyon:
      cell.brightness = 0.1 + 0.24 * noise(u * 0.25 + s * 0.25, wallY * 1.6) +
          (std::sin(wallY * 2.4 + noise(s * 0.2, u * 0.2) * 3) > 0.3 ? 0.1 : 0);
      break;
    default:
      cell.brightness += 0.1 + (noise(u * 0.4 + s * 0.25, wallY * 0.8) - 0.5) * 0.25;
  }
  return true;
}

} // namespace voidroll
