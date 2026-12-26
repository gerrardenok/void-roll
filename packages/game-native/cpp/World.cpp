#include "AsciiRenderer.h"

#include <algorithm>
#include <cmath>

#include "Glyphs.h"
#include "MathUtils.h"
#include "SceneLayout.h"

namespace voidroll {

namespace {

constexpr double kViewDistance = 125;
constexpr double kDepthStep = 1.02;
// A road at least this much higher passes over the ball, a lower one stands beside.
constexpr double kOverhead = 4.5;
// Heights this close belong to one bridge.
constexpr double kSameDeck = 1.5;
// The most metres one row stands for: over the top of a hill it would be endless.
constexpr double kLongestSpan = 9;

} // namespace

// Slices stand still before the camera, and an obstacle that waits for the next one would jump.
void AsciiRenderer::findBorders(double nearest) {
  borders_.clear();
  for (const Obstacle& o : obstacles_) {
    for (const double s : {o.liveZ, o.liveZ + o.length}) {
      const double z = s - cameraS_ + 1e-6;
      if (z > nearest && z < kViewDistance) borders_.push_back(z);
    }
  }
  std::sort(borders_.begin(), borders_.end());
}

// The camera looks into the bend before the ball gets there.
void AsciiRenderer::turnCamera() {
  double look = 0, sum = 0;
  for (int z = 0; z < 22; z++) {
    sum += at(curvatures_, header_[scene::Distance] + z) * 0.62;
    look += sum;
  }
  turn_ = -look / 22 * 0.55;
  voidAhead_ = std::any_of(biomes_.begin(), biomes_.end(), [&](const BiomeSpan& b) {
    return b.biome == Void && b.to > cameraS_ - 30 && b.from < cameraS_ + 420;
  });
}

void AsciiRenderer::drawWorld() {
  turnCamera();
  double angle = turn_;
  const double nearest = firstPerson_ ? 0.75 : 1.25;
  double center = -angle * back_ * 0.6 + angle * nearest;
  bend_ = 0;
  bool ballPlaced = false;

  std::fill(top_.begin(), top_.end(), rows_);
  std::fill(lastHeight_.begin(), lastHeight_.end(), -99);
  std::fill(slabSlice_.begin(), slabSlice_.end(), -9);
  sliceNumber_ = 0;

  findBorders(nearest);
  auto border = borders_.begin();
  double previous = nearest / kDepthStep;
  double next = nearest;
  while (next < kViewDistance) {
    const bool extra = border != borders_.end() && *border < next;
    const double z = extra ? *border++ : next;
    if (!extra) next *= kDepthStep;
    if (z - previous < 1e-5) continue;
    Slice slice{};
    slice.z = z;
    slice.extra = extra;
    slice.step = z * (kDepthStep - 1);
    slice.dz = z - previous;
    previous = z;
    slice.s = cameraS_ + z;
    slice.curvature = at(curvatures_, slice.s);
    if (z > back_) angle += slice.curvature * 0.62 * slice.dz;
    angle = std::clamp(angle, -1.5, 1.5);
    center += angle * slice.dz;
    if (!ballPlaced && z >= back_) {
      bend_ = center / z;
      ballPlaced = true;
    }
    slice.center = center;
    // 0 is as good as 1, and 255 is the sky.
    depth_ = static_cast<uint8_t>(std::min(254.0, z * kDepthUnits));
    prepareSlice(slice);
    drawSlice(slice);
    paint(Part::Structure);
    drawSparks(slice);
  }
}

void AsciiRenderer::prepareSlice(Slice& slice) {
  const double s = slice.s;
  const double d = header_[scene::Distance];
  slice.roadY = at(heights_, s) - cameraY_;
  slice.scale = focal_ / slice.z;
  slice.fog = std::exp(-slice.z / (firstPerson_ ? 44.0 : 48.0));
  slice.cellWidth = slice.z / focal_ * cellWidth_;
  slice.rowHeight = cellHeight_ / slice.scale;
  const double slope = (at(heights_, s + 6) - at(heights_, s - 6)) / 12;
  const double seenFrom = std::max(0.1, slope * slice.z - slice.roadY);
  slice.span = std::clamp(slice.rowHeight * slice.z / seenFrom, slice.step, kLongestSpan);
  slice.smear = std::max(slice.span, header_[scene::Speed] / 24);
  slice.melt = std::max(slice.span * 4, header_[scene::Speed] / 24);
  // At speed only every fourth line stays: more than three flashes a second hurt the eyes.
  const bool longLine = positiveMod(static_cast<int64_t>(roundHalfUp(s / 3)), 4) == 0;
  slice.crossLine = stripes(s, 3, 0.2, slice.melt) * (longLine ? 1 : 1 - fast_);
  slice.wideBand = stripes(s - 3, 12, 6, slice.melt);
  slice.pool = 0.34 * std::exp(-(s - d - 3) * (s - d - 3) / 70);
  edge_ = 4 + std::max(0.4, slice.cellWidth * 1.1);

  size_t b = 0;
  while (b + 1 < biomes_.size() && biomes_[b].to < s) b++;
  const BiomeSpan& span = biomes_[b];
  biome_ = span.biome;
  biomeShare_ =
      smoothstep(span.from, span.from + 45, s) * (1 - smoothstep(span.to - 45, span.to, s));
  railNow_ = s < 0 || at(rails_, std::floor(s)) != 0;

  const double half = slice.step / 2 + 0.35;
  arch_ = biome_ == Arches && biomeShare_ > 0.05 && std::abs(s - roundHalfUp(s / 11) * 11) < half;
  gate_ = std::any_of(
      gates_.begin(), gates_.end(), [&](double z) { return std::abs(z - s) < half + 0.3; });

  active_.clear();
  shadows_.clear();
  marks_.clear();
  beam_ = false;
  slice.arrows = 0;
  for (Obstacle& o : obstacles_) {
    if (o.type == Beam) {
      if (std::abs(o.liveZ - s) < slice.step / 2 + 0.22 && d < o.liveZ + 0.5) beam_ = true;
      continue;
    }
    const bool flat = o.isPit() || (o.type == Riser && o.height < 0.1);
    if (flat && s > o.liveZ - 0.45 - slice.smear && s < o.liveZ + o.length + slice.smear) {
      marks_.push_back(&o);
    }
    const double speed = header_[scene::Speed];
    if (o.full && speed > 0) {
      const double arrows = band(s, o.z - speed * 0.4, o.z - speed * 0.12, slice.smear);
      slice.arrows = std::max(slice.arrows, arrows);
    }
    if (s >= o.liveZ && s <= o.liveZ + o.length) {
      // What is passed sinks, so that it does not hide the ball.
      o.shown = o.height * std::clamp(1 - (d - o.liveZ - o.length - 0.2) * 1.3, 0.0, 1.0);
      if (o.isPit() || o.shown > 0.04) active_.push_back(&o);
    } else if (!o.isPit() && o.height > 0.3 && o.liveZ > s && o.liveZ - s < 2) {
      shadows_.push_back(&o);
    }
  }

  liftNow_ = at(lifts_, s);
  sideDecks_.clear();
  overDecks_.clear();
  pillar_ = false;
  const double y0 = at(heights_, s);
  for (Deck deck : decksAt(static_cast<int64_t>(std::floor(s)))) {
    deck.above = deck.height - y0;
    (deck.above > kOverhead ? overDecks_ : sideDecks_).push_back(deck);
  }
  if (!overDecks_.empty()) {
    const auto& before = decksAt(static_cast<int64_t>(std::floor(s - slice.step - 1)));
    pillar_ = std::none_of(before.begin(), before.end(), [&](const Deck& q) {
      return q.height - y0 >= kOverhead && q.left < 6 && q.right > -6 &&
          std::any_of(overDecks_.begin(), overDecks_.end(), [&](const Deck& o) {
               return std::abs(q.height - o.height) < 3;
             });
    });
  }
  if (!slice.extra) sliceNumber_++;
}

AsciiRenderer::Ground AsciiRenderer::groundAt(double u, double s) {
  Ground ground;
  const double side = std::abs(u);
  if (side <= kRoadHalf) {
    for (const Obstacle* o : active_) {
      if (u <= o->left || u >= o->right) continue;
      ground.obstacleType = o->type;
      ground.length = o->length;
      if (o->type == Boulder) {
        const double q = (u - (o->left + o->right) / 2) / ((o->right - o->left) / 2);
        ground.height = o->shown * std::sqrt(std::max(0.0, 1 - q * q));
      } else {
        ground.height = o->isPit() ? -9 : o->shown;
      }
      break;
    }
    return ground;
  }
  if (side < edge_) {
    ground.height = beam_ ? 2.6 : railNow_ ? 0.55 : -0.12;
    return ground;
  }
  if ((arch_ || gate_) && side > 4.6 && side < 5.4) {
    ground.height = 6.4;
    ground.built = true;
    return ground;
  }
  if (pillar_ && side > 5.3 && side < 6.3) {
    for (const Deck& o : overDecks_) {
      if (u > o.left && u < o.right) return {o.above - 0.9, -1, 2, true};
    }
  }
  double top = -1e9;
  for (const Deck& o : sideDecks_) {
    if (u > o.left && u < o.right) top = std::max(top, o.above);
  }
  const double land = sceneryAt(u, s) - liftNow_;
  return top > land ? Ground{top, -1, 1, true} : Ground{land, -1, 0, false};
}

void AsciiRenderer::drawSlice(const Slice& slice) {
  double leftHeight = 0;
  for (int c = 0; c < columns_; c++) {
    const auto column = static_cast<size_t>(c);
    const double px = (c + 0.5) * cellWidth_ - centerX_;
    const double u = px * slice.z / focal_ + cameraX_ - slice.center;
    if (slice.extra && std::abs(u) > kRoadHalf) continue;
    const Ground ground = groundAt(u, slice.s);
    const double h = ground.height;
    const double tilt = horizon_ + cameraRoll_ * px;
    const int top = top_[column];
    const bool isFace = h > lastHeight_[column] + 0.35;
    lastHeight_[column] = h;
    const double left = c == 0 ? h : leftHeight;
    leftHeight = h;

    paint(Part::Structure);
    if (!slice.extra) {
      if ((arch_ || gate_) && std::abs(u) < 5.4) drawArch(slice, c, u, tilt);
      drawOverhead(slice, c, u, tilt);
    }
    if (beam_ && std::abs(u) < 4.4) {
      paint(Part::Obstacle);
      drawBeam(slice, c, u, tilt);
    }

    const double first = std::ceil((tilt - (slice.roadY + h) * slice.scale) / cellHeight_ - 0.5);
    if (top <= 0 || first >= top) continue;
    const int from = std::max(0, static_cast<int>(first));
    top_[column] = from;

    const Cell base = surface(slice, ground, u, left);
    const double side = std::abs(u);
    // A pit is as dark as the sky, so nobody takes it for the road.
    if (side <= kRoadHalf) paint(h > 0.02 ? Part::Obstacle : h < -1 ? Part::Sky : Part::Road);
    else if (side < edge_) paint(Part::Edge);
    else paint(ground.built ? Part::Structure : Part::Land);
    const bool lit = side < edge_ && (base.tint != 0 || h > 0.02);
    const double fog = lit ? std::sqrt(std::sqrt(slice.fog)) : slice.fog;
    for (int r = from; r < top; r++) {
      const size_t index = cellAt(c, r);
      if (filled(index)) continue;
      Cell cell = base;
      if (isFace) {
        const double wallY = (tilt - (r + 0.5) * cellHeight_) / slice.scale - slice.roadY;
        if (!face(slice, ground, u, wallY, cell)) continue;
        // Below its rim the wall of a pit is dark too, or the pit looks like a box.
        if (side <= kRoadHalf && h <= 0.02) paint(border(-wallY, 0.25, slice.rowHeight) > 0.5 ? Part::Road : Part::Sky);
      } else if (side > 4.4 && h < -6) {
        cell.brightness *= std::clamp(1 + (h + 6) * 0.16, 0.35, 1.0);
      }
      put(index, mix(kGlow, cell.brightness, fog), cell.tint * fog, slice.z > 70 ? 0 : cell.glyph);
    }
  }
}

void AsciiRenderer::drawArch(const Slice& slice, int column, double u, double tilt) {
  const int from = std::max(
      0, rowOf(tilt - (slice.roadY + 6.4) * slice.scale));
  const int to = std::min(
      top_[static_cast<size_t>(column)],
      rowOf(tilt - (slice.roadY + 5.5) * slice.scale));
  for (int r = from; r < to; r++) {
    const size_t index = cellAt(column, r);
    if (filled(index)) continue;
    // A gate is a checkered flag, an arch is plain.
    const double wallY = (tilt - (r + 0.5) * cellHeight_) / slice.scale - slice.roadY;
    const double check = std::floor(wallY * 2.2);
    const double checker = isOdd(std::floor(u * 2) + check) ? 0.95 : 0.4;
    put(index, mix(kGlow, gate_ ? checker : 0.62, slice.fog), gate_ ? 0.9 * slice.fog : 0,
        gate_ ? 0 : gEquals);
  }
}

// Finds the road overhead that the previous slice of this column has drawn, by its height:
// two bridges in a row must not grow together. A new one takes the place not used the longest.
size_t AsciiRenderer::slabOf(int column, double height, bool& open) const {
  const size_t from = static_cast<size_t>(column) * kSlabs;
  size_t oldest = from;
  for (size_t i = from; i < from + kSlabs; i++) {
    if (slabSlice_[i] == sliceNumber_ - 1 && std::abs(slabHeight_[i] - height) < kSameDeck) {
      open = true;
      return i;
    }
    if (slabSlice_[i] < slabSlice_[oldest]) oldest = i;
  }
  open = false;
  return oldest;
}

void AsciiRenderer::drawOverhead(const Slice& slice, int column, double u, double tilt) {
  const int top = top_[static_cast<size_t>(column)];
  for (const Deck& o : overDecks_) {
    if (u <= o.left || u >= o.right) continue;
    bool open = false;
    const size_t slab = slabOf(column, o.height, open);
    const double under = tilt - (slice.roadY + o.above - 1) * slice.scale;
    // A bright front edge first, then the dark underside.
    const bool front = !open;
    const double start = front ? tilt - (slice.roadY + o.above + 0.5) * slice.scale : slabY_[slab];
    const int from = std::max(0, rowOf(start));
    const int end = rowOf(under);
    const int to = std::min(top, front ? std::max(end, from + 1) : end);
    slabHeight_[slab] = o.height;
    const int rim = rimRows(slice);
    slabY_[slab] = under;
    slabSlice_[slab] = sliceNumber_;
    for (int r = from; r < to; r++) {
      const size_t index = cellAt(column, r);
      if (filled(index)) continue;
      // Beams along the road: anything across it would flicker at speed.
      double light = 0.1 + (isOdd(std::floor(u)) ? 0.07 : 0);
      int glyph = 0;
      if (front) {
        const bool border = r < from + rim;
        light = border ? 1 : isOdd(std::floor(u * 1.4)) ? 0.75 : 0.45;
        glyph = border ? gEquals : gHash;
      }
      put(index, mix(kGlow, light, slice.fog), 0, glyph);
    }
  }
}

void AsciiRenderer::drawBeam(const Slice& slice, int column, double u, double tilt) {
  const int from = std::max(
      0, rowOf(tilt - (slice.roadY + 2.6) * slice.scale));
  const int end =
      rowOf(tilt - (slice.roadY + 1.9) * slice.scale);
  const int to = std::min(top_[static_cast<size_t>(column)], std::max(from + 1, end));
  const int rim = rimRows(slice);
  for (int r = from; r < to; r++) {
    const size_t index = cellAt(column, r);
    if (filled(index)) continue;
    const bool border = r < from + rim || r >= to - rim;
    const double stripe = stripes(u, 1 / 1.1, 0.5 / 1.1, slice.cellWidth);
    put(index, border ? 1 : mix(0.25, 0.8, stripe), 1, border ? gEquals : gCross);
  }
}

void AsciiRenderer::drawSparks(const Slice& slice) {
  for (const Spark& spark : sparks_) {
    if (spark.z > slice.s || spark.z <= slice.s - slice.dz) continue;
    const double half = 0.62 * slice.scale;
    const double turn = 0.35 + 0.65 * std::abs(std::cos(time_ * 3 + spark.z));
    const double wide = std::max(cellWidth_ * 0.6, half * 0.62 * turn);
    const double x = centerX_ + (spark.x - cameraX_ + slice.center) * slice.scale;
    const double bob = calm_ ? 0 : 0.12 * std::sin(time_ * 4);
    const double y = horizon_ + cameraRoll_ * (x - centerX_) -
        (slice.roadY + 0.95 + bob) * slice.scale;
    const int rowTo = std::min(rows_ - 1, static_cast<int>(std::floor((y + half) / cellHeight_)));
    const int colTo = std::min(columns_ - 1, static_cast<int>(std::floor((x + wide) / cellWidth_)));
    for (int r = std::max(0, static_cast<int>(std::floor((y - half) / cellHeight_))); r <= rowTo; r++) {
      for (int c = std::max(0, static_cast<int>(std::floor((x - wide) / cellWidth_))); c <= colTo; c++) {
        const double px = (c + 0.5) * cellWidth_;
        const double e =
            std::abs(px - x) / wide + std::abs((r + 0.5) * cellHeight_ - y) / half;
        const size_t index = cellAt(c, r);
        if (e < 1.12 && !filled(index)) put(index, e > 0.62 ? 1 : px < x ? 0.95 : 0.45, 0, 0);
      }
    }
  }
}

} // namespace voidroll
