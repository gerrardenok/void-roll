#include <algorithm>
#include <cmath>

#include "../BallPattern.h"
#include "../MathUtils.h"
#include "FrameBuilder.h"

// What stands beside the road. Every thing has its place for good, found from the numbers of a
// grid, so nothing is stored and nothing jumps.
namespace voidroll::gpu {

namespace {

// The land hides the lowest part of a thing, or it would hang over a slope.
constexpr double kSunk = 0.8;
// The road with its rails.
constexpr double kRoadside = 4.7;

constexpr Vec4 kWhite{0.95f, 0.95f, 0.95f, 1};
constexpr Vec4 kGold{1.0f, 0.78f, 0.28f, 1};

float f(double value) {
  return static_cast<float>(value);
}

constexpr float paintOf(int biome, Paint paint) {
  return static_cast<float>(biome * static_cast<int>(kPaints) + static_cast<int>(paint));
}

const Vec4& inkOf(const Look& look, int biome, Paint paint) {
  return look.colors[static_cast<size_t>(paintOf(biome, paint)) * 2];
}

Vec4 lit(const Vec4& color, double light) {
  return {color.x, color.y, color.z, f(light)};
}

Vec4 blend(const Vec4& a, const Vec4& b, double share) {
  return {f(mix(a.x, b.x, share)), f(mix(a.y, b.y, share)), f(mix(a.z, b.z, share)), 1};
}

// Colors of the toys on a tree, the same as lamp_color in scene.glsl.
Vec4 toyColor(int i) {
  constexpr std::array<Vec4, 4> kToys{
      {{1.0f, 0.24f, 0.22f, 1}, kGold, {0.3f, 1.0f, 0.45f, 1}, {0.35f, 0.65f, 1.0f, 1}}};
  return kToys[static_cast<size_t>(i) % kToys.size()];
}

} // namespace

// Things rise out of the haze at the end of the view and from the ground at a border of locations.
double FrameBuilder::grownAt(double s) const {
  return shareAt(s) * (1 - smoothstep(kFar - 30, kFar - 2, s - cameraS_));
}

bool FrameBuilder::isSeen(const Frame& frame, double u, double s, double radius) const {
  const double z = s - cameraS_;
  if (z < -radius || z > kFar) return false;
  const auto i = static_cast<int64_t>(std::floor(s)) - firstMetre_;
  if (i < 0 || i >= frame.metres) return false;
  const double x = static_cast<double>(frame.track[static_cast<size_t>(i)].z) + u - cameraX_;
  return std::abs(x) < std::max(z, 0.0) * width_ / (2 * focal_) * 1.25 + radius + 4;
}

// Another stretch of the road may pass here.
bool FrameBuilder::isFree(double u, double s, double radius) const {
  const auto from = static_cast<int64_t>(std::floor(s - radius)) - firstMetre_;
  const auto to = static_cast<int64_t>(std::floor(s + radius)) - firstMetre_;
  for (int64_t i = std::max<int64_t>(from, 0); i <= to && i < static_cast<int64_t>(decks_.size()); i++) {
    for (const Deck& deck : decks_[static_cast<size_t>(i)]) {
      if (u + radius > deck.left && u - radius < deck.right) return false;
    }
  }
  return true;
}

template <typename Add>
void FrameBuilder::scatter(
    int biome, double across, double along, double reach, const Frame& frame, Add add) const {
  const auto rows = std::pair{std::floor((cameraS_ + kNear) / along), std::ceil((cameraS_ + kFar) / along)};
  const double columns = std::ceil(reach / across);
  for (double cz = rows.first; cz <= rows.second; cz++) {
    for (double cx = -columns; cx < columns; cx++) {
      const double q = hashPair(cx + 7, cz), r = hashPair(cz, cx + 3);
      const double u = (cx + 0.3 + r * 0.4) * across, s = (cz + 0.3 + q * 0.4) * along;
      if (s < 0 || biomeAt(s) != biome || !isSeen(frame, u, s, across / 2)) continue;
      add(u, s, q, r);
    }
  }
}

void FrameBuilder::buildScenery(const Look& look, Frame& frame) {
  addCity(look, frame);
  addForest(look, frame);
  addSpikes(look, frame);
  addCanyon(look, frame);
  addWasteland(look, frame);
  addRuins(look, frame);
  addVoid(look, frame);
  addDebris(look, frame);
  if (holiday_) addHolidayTrees(look, frame);
}

void FrameBuilder::addFir(
    const Look& look, Frame& frame, const Vec4& where, double radius, double height, double seed,
    bool dressed) {
  const bool colored = frame.decor.y > 0;
  const Vec4& land = inkOf(look, Biome::Forest, LandPaint);
  // The land may be under snow, but the needles stay green.
  const Vec4 green = !colored ? land
      : blend({0.3f, 0.72f, 0.42f, 1}, {0.24f, 0.6f, 0.5f, 1}, seed);
  frame.props.push_back(
      {where, {f(radius), f(height), FirProp, f(seed)}, lit(green, 0.95 + 0.3 * seed),
       {holiday_ ? (dressed ? 0.75f : 1.0f) : 0.0f, dressed ? 1.0f : 0.0f, 0, 0}});
  if (!dressed || height < 2) return;
  frame.props.push_back(
      {{where.x, f(where.y + height * 1.03), where.z, where.w},
       {f(radius * 0.36), 1, StarProp, 0}, lit(colored ? kGold : kWhite, 1), {}});
  if (where.z - cameraS_ > 55) return;
  // Toys hang from the ends of the branches.
  constexpr int kToys = 14;
  for (int i = 0; i < kToys; i++) {
    const int tier = i % 4;
    const double turn = i * 2.39996 + seed * 9;
    const double r = radius * (1 - tier * 0.215) * 0.96;
    const double size = 0.055 * height * (0.55 + 0.25 * hashPair(i, 5));
    frame.props.push_back(
        {{f(where.x + std::cos(turn) * r), f(where.y + height * (0.1 + tier * 0.215) - size * 1.3),
          f(where.z + std::sin(turn) * r), where.w},
         {f(size / 2), f(size), BaubleProp, 0}, lit(colored ? toyColor(i + i / 4) : kWhite, 1), {}});
  }
}

void FrameBuilder::addForest(const Look& look, Frame& frame) {
  scatter(Biome::Forest, 6, 7, 48, frame, [&](double u, double s, double q, double r) {
    const double grown = grownAt(s);
    const double height = (7 + q * 9) * grown;
    const double radius = height * (0.2 + 0.05 * r);
    if (r < 0.12 || grown < 0.05 || std::abs(u) < kRoadside + radius || !isFree(u, s, radius)) return;
    const bool dressed = holiday_ && std::abs(u) < 14 && r > 0.55;
    addFir(look, frame, {f(u), f(-kSunk), f(s), 0}, radius, height, hashPair(s, u * 7), dressed);
  });
}

void FrameBuilder::addSpikes(const Look& look, Frame& frame) {
  const Vec4& ink = inkOf(look, Biome::Spikes, StructurePaint);
  scatter(Biome::Spikes, 7, 7, 42, frame, [&](double u, double s, double q, double r) {
    const double height = (9 + q * 17) * grownAt(s), radius = 0.7 + q * 0.8;
    // It leans, so its top is further from its foot.
    if (height < 1 || std::abs(u) < kRoadside + radius + height * 0.09 ||
        !isFree(u, s, radius + 1)) return;
    const Vec4 where{f(u), f(-kSunk), f(s), 0};
    const float snow = holiday_ ? 1 : 0;
    frame.props.push_back({where, {f(radius), f(height), CrystalProp, f(r)}, lit(ink, 0.85), {snow}});
    // A smaller one grows from the same root.
    frame.props.push_back(
        {{f(u + (u < 0 ? -1 : 1) * radius), f(-kSunk), f(s + 0.7), 0},
         {f(radius * 0.6), f(height * 0.45), CrystalProp, f(q)}, lit(ink, 0.7), {snow}});
  });
}

// Stones lie where they fell from the cliffs. The cliffs themselves are the land.
void FrameBuilder::addCanyon(const Look& look, Frame& frame) {
  // Under the snow the land is white, the stone is not.
  const Vec4 stone = frame.decor.y > 0 ? Vec4{0.8f, 0.5f, 0.4f, 1}
                                       : inkOf(look, Biome::Canyon, LandPaint);
  addStones(Biome::Canyon, stone, 1.5, frame);
}

void FrameBuilder::addWasteland(const Look& look, Frame& frame) {
  addStones(Biome::Wasteland, inkOf(look, Biome::Wasteland, StructurePaint), 1.9, frame);
}

void FrameBuilder::addStones(int biome, const Vec4& stone, double largest, Frame& frame) {
  scatter(biome, 5, 6, 40, frame, [&](double u, double s, double q, double r) {
    const double grown = grownAt(s);
    // Most of them are small.
    const double radius = 0.35 + q * q * q * largest;
    if (r < 0.45 || grown < 0.05 || std::abs(u) < kRoadside + 1.3 * radius ||
        !isFree(u, s, radius)) return;
    frame.props.push_back(
        {{f(u), f(radius * 0.15 * grown), f(s), 0},
         {f(radius * 1.25), f(radius * 0.85 * grown), RockProp, f(hashPair(s, u * 5))},
         lit(stone, 0.85), {holiday_ ? 1.0f : 0.0f}});
  });
}

void FrameBuilder::addRuins(const Look& look, Frame& frame) {
  const Vec4& stone = inkOf(look, Biome::Arches, StructurePaint);
  scatter(Biome::Arches, 9, 11, 32, frame, [&](double u, double s, double q, double r) {
    const double grown = grownAt(s);
    const double radius = 0.8 + 0.4 * r;
    if (q < 0.3 || grown < 0.05 || std::abs(u) < kRoadside + 2 + radius || !isFree(u, s, radius)) return;
    frame.props.push_back(
        {{f(u), f(-kSunk), f(s), 0}, {f(radius), f((6 + q * 11) * grown), ColumnProp, f(r)},
         lit(stone, 0.9), {holiday_ ? 1.0f : 0.0f}});
  });
}

// Pieces of the land hang where the void has broken it off.
void FrameBuilder::addDebris(const Look& look, Frame& frame) {
  constexpr double kReach = 62;
  constexpr int kPieces = 26;
  const bool colored = frame.decor.y > 0;
  for (size_t b = 0; b < biomes_.size(); b++) {
    if (biomes_[b].biome != Biome::Void) continue;
    const auto edge = [&](double border, double way, int land) {
      if (land == Biome::Ocean || land == Biome::Void) return;
      // There is bare rock under the grass.
      const Vec4& ground = inkOf(look, land, LandPaint);
      const Vec4 stone = colored ? blend(ground, {0.62f, 0.45f, 0.34f, 1}, 0.75) : ground;
      for (int i = 0; i < kPieces; i++) {
        const double q = hashPair(i, border), r = hashPair(border, i + 5);
        const double far = (i + q) / kPieces;
        const double s = border + way * (4 + far * kReach);
        const double size = (1.1 + 2.6 * r) * (1 - 0.7 * far);
        const double u = (i % 2 ? 1 : -1) * (6.5 + size + r * 5 + q * 12);
        const double grown = 1 - smoothstep(kFar - 30, kFar - 2, s - cameraS_);
        if (s < 0 || grown < 0.05 || !isSeen(frame, u, s, size) || !isFree(u, s, size)) continue;
        const double sway = calm_ ? 0 : std::sin(time_ * 0.5 + q * 20) * 0.4;
        frame.props.push_back(
            {{f(u), f(at(heights_, s) - at(lifts_, s) - 7 - far * 9 + r * 8 + sway), f(s), 1},
             {f(size * grown), f(size * 0.7 * grown), RockProp, f(q)}, lit(stone, 0.85),
             {holiday_ ? 1.0f : 0.0f}});
      }
    };
    if (b > 0) edge(biomes_[b].from, 1, std::clamp(biomes_[b - 1].biome, 0, 7));
    if (b + 1 < biomes_.size()) edge(biomes_[b].to, -1, std::clamp(biomes_[b + 1].biome, 0, 7));
  }
}

// Open space with the traffic of the future: the road goes through rings of light, ships pass by,
// stations and asteroids hang far from it.
void FrameBuilder::addVoid(const Look& look, Frame& frame) {
  const Vec4& glow = inkOf(look, Biome::Void, EdgePaint);
  const bool colored = frame.decor.y > 0;
  const Vec4 metal = colored ? Vec4{0.72f, 0.77f, 0.9f, 1} : glow;
  const Vec4 stone = colored ? Vec4{0.62f, 0.54f, 0.56f, 1} : glow;
  constexpr double kRings = 48, kRingRadius = 9;
  for (double s = std::ceil((cameraS_ + kNear) / kRings) * kRings; s < cameraS_ + kFar; s += kRings) {
    const double grown = s < 0 || biomeAt(s) != Biome::Void ? 0 : grownAt(s);
    if (grown < 0.05 || !isFree(0, s, kRingRadius + 1)) continue;
    frame.props.push_back(
        {{0, f(at(heights_, s) + 2.6), f(s), 1},
         {f(kRingRadius), f(0.42 * grown), RingProp, isOdd(s / kRings) ? 1.0f : 0.0f},
         lit(glow, 0.9), {0, 1, 0, 0}});
  }
  scatter(Biome::Void, 9, 11, 63, frame, [&](double u, double s, double q, double r) {
    const double grown = grownAt(s);
    if (q < 0.45 || grown < 0.05 || std::abs(u) < 12 || !isFree(u, s, 3)) return;
    const double road = at(heights_, s) - at(lifts_, s);
    const double size = (0.4 + (q - 0.45) * 4) * grown, seed = hashPair(s, u * 3);
    frame.props.push_back(
        {{f(u), f(road - 14 + r * 34), f(s), 1}, {f(size), f(size * 0.8), RockProp, f(seed)},
         lit(stone, 0.9), {0, 0, calm_ ? 0.0f : f(10 + std::floor(seed * 25)), 0}});
  });
  scatter(Biome::Void, 34, 70, 68, frame, [&](double u, double s, double q, double r) {
    const double grown = grownAt(s), radius = 6 + r * 4;
    if (grown < 0.05 || std::abs(u) < 11 + radius || !isFree(u, s, radius)) return;
    const double middle = at(heights_, s) - at(lifts_, s) + 3 + q * 12;
    frame.props.push_back(
        {{f(u), f(middle - radius * 1.1), f(s), 1},
         {f(radius * grown), f(radius * 2 * grown), StationProp, f(r)}, lit(metal, 1.5), {}});
    // A wheel lies around the hub.
    frame.props.push_back(
        {{f(u), f(middle + radius * 0.55), f(s), 1},
         {f(radius * 0.62 * grown), f(0.22 * grown), RingProp, 0}, lit(metal, 0.9),
         {0, 1, 0, 1.35f}});
  });
  // Ships are faster than the ball. Each one takes another lane when it comes again.
  constexpr int kShips = 4;
  for (int i = 0; i < kShips; i++) {
    const double way = (calm_ ? 0 : time_ * (11 + 3 * i)) + i * 41 + 25;
    const double lap = std::floor(way / kFar), z = way - lap * kFar;
    const double q = hashPair(lap, i + 31), r = hashPair(i + 57, lap);
    const double s = cameraS_ + z, side = (i % 2) ? 1 : -1;
    if (biomeAt(s) != Biome::Void) continue;
    const double u = side * (8.5 + q * 9), size = (1.5 + r) * grownAt(s);
    if (size < 0.1 || !isFree(u, s, 3) || !isSeen(frame, u, s, 3)) continue;
    frame.props.push_back(
        {{f(u), f(at(heights_, s) + 2 + r * 8), f(s), 1}, {f(size), f(size * 3.4), ShipProp, f(q)},
         lit(metal, 1), {}});
  }
}

void FrameBuilder::addCity(const Look& look, Frame& frame) {
  (void)look;
  constexpr double kAcross = 7, kAlong = 9;
  constexpr float kPaint = paintOf(Biome::City, StructurePaint);
  const double first = std::floor((cameraS_ + kNear) / kAlong), last = std::ceil((cameraS_ + kFar) / kAlong);
  for (double cz = std::max(first, 0.0); cz <= last; cz++) {
    const double from = cz * kAlong, to = from + 6.5, s = (from + to) / 2;
    if (biomeAt(s) != Biome::City) continue;
    const double grown = grownAt(s);
    if (grown < 0.03) continue;
    const double base = at(heights_, s) - at(lifts_, s) - 10;
    for (const double side : {-1.0, 1.0}) {
      for (double cx = 0; cx < 5; cx++) {
        const double q = hashPair(cx * side + side * 50, cz);
        const double near = kRoadside + 0.9 + cx * kAcross;
        const double u = side * (near + 2.5);
        if (!isSeen(frame, u, s, 4) || !isFree(u, s, 3.4)) continue;
        const double top = base + grown * (q < 0.15 ? 5 : 9 + q * q * 24 + cx * 2.5);
        const auto house = [&](double left, double right, double a, double b, double low, double high,
                               BoxKind kind, double light) {
          frame.boxes.push_back(
              {{f(left), f(right), f(low), f(high)}, {f(a), f(b), static_cast<float>(kind), 1},
               {kPaint, f(light), 0, f(q)}});
        };
        house(u - 2.5, u + 2.5, from, to, base, top, BuildingBox, 0.42);
        if (q > 0.45) {
          // The upper floors are narrower.
          house(u - 1.7, u + 1.7, from + 1.1, to - 1.1, top, top + 4.5 * grown, BuildingBox, 0.5);
        }
        if (q > 0.6) {
          const double roof = top + 4.5 * grown;
          house(u - 0.12, u + 0.12, s - 0.12, s + 0.12, roof, roof + 5 * grown, PlainBox, 1);
        }
      }
    }
  }
}

// Wherever the road goes, dressed trees stand beside it at the New Year, each on a present.
void FrameBuilder::addHolidayTrees(const Look& look, Frame& frame) {
  constexpr double kStep = 21;
  for (double cz = std::max(0.0, std::floor((cameraS_ + kNear) / kStep));
       cz * kStep < cameraS_ + kFar; cz++) {
    double s = cz * kStep + 9;
    // In the city they stand in the gaps between the houses.
    if (biomeAt(s) == Biome::City) s = std::round((s - 7.75) / 9) * 9 + 7.75;
    // The forest has enough of its own.
    if (biomeAt(s) == Biome::Forest) continue;
    const double u = isOdd(cz) ? -6.5 : 6.5;
    const double grown = 1 - smoothstep(kFar - 30, kFar - 2, s - cameraS_);
    if (grown < 0.05 || !isFree(u, s, 1.6) || !isSeen(frame, u, s, 1.6)) continue;
    const double road = at(heights_, s), seed = hashPair(cz, 77);
    frame.boxes.push_back(
        {{f(u - 1.15), f(u + 1.15), f(road - 1.5), f(road)}, {f(s - 1.15), f(s + 1.15), GiftBox, 1},
         {paintOf(biomeAt(s), StructurePaint), 1, 0, f(static_cast<int>(cz) % 4)}});
    addFir(look, frame, {f(u), f(road), f(s), 1}, 1.45, (5 + seed) * grown, seed, true);
  }
}

// The greeting has its own small world: a square under snow with a tree in the middle.
void FrameBuilder::buildGreeting(const Look& look, Frame& frame) {
  constexpr double kTree = 13, kHeight = 8.6;
  constexpr size_t kMetres = 150;
  frame.world = true;
  frame.decor.z = 1;
  frame.pattern = kToyPattern;
  heights_.assign(kMetres, 0);
  // The land lies as high as the square.
  lifts_.assign(kMetres, -2.4);
  curvatures_.assign(kMetres, 0);
  rails_.assign(kMetres, 0);
  decks_.assign(kMetres, {});
  biomes_.assign(1, {Biome::Forest, -99, 1e9});
  firstMetre_ = -12;
  // The letter lies over the lower part of the screen.
  focal_ = std::min(width_ * 1.3, height_ * 0.6);
  horizon_ = height_ * 0.4;
  // The view drifts a little, so the picture is alive.
  cameraX_ = calm_ ? 0 : std::sin(time_ * 0.35) * 0.55;
  cameraY_ = 2.5;
  cameraS_ = 0;
  cameraRoll_ = fast_ = turn_ = back_ = 0;
  firstPerson_ = true;
  voidAhead_ = false;
  waterTime_ = 0;
  planetRadius_ = 0.12;
  planetElevation_ = 0.36;
  yaw_ = 0;
  buildTrack(frame);
  frame.calm = 1;
  frame.rowGap = 0;
  frame.arches = {0, 0, 0, f(time_)};

  const auto metre = [](double value) { return Vec4{0, 0, f(value), 1}; };
  Vec4 tree = metre(kTree);
  tree.y = -0.1f;
  addFir(look, frame, tree, 2.7, kHeight, 0.37, true);
  // A wood stands around.
  for (int i = 0; i < 34; i++) {
    const double q = hashPair(i, 21), r = hashPair(i, 22), side = i % 2 ? 1 : -1;
    const double s = 17 + i * 1.3, height = 5 + q * 5;
    const double u = side * (3.6 + s * 0.13 + r * s * 0.3);
    addFir(look, frame, {f(u), std::abs(u) < 4.4 ? -0.3f : -1.0f, f(s), 1}, height * 0.24, height, q, false);
  }
  constexpr std::array<std::array<double, 5>, 6> kGifts{{
      {-2.6, 10.6, 1.25, 1.0, 0}, {-1.35, 10.0, 0.9, 0.7, 1}, {-3.1, 9.6, 0.7, 0.6, 2},
      {2.9, 11.6, 1.2, 1.35, 3}, {0.1, 10.2, 0.75, 0.5, 2}, {-2.5, 10.7, 0.75, 1.6, 3}}};
  for (const auto& [u, s, size, top, tone] : kGifts) {
    // The last one lies on the first.
    const double low = top > 1.5 ? 1 : 0;
    frame.boxes.push_back(
        {{f(u - size / 2), f(u + size / 2), f(low), f(top)}, {f(s - size / 2), f(s + size / 2), GiftBox, 1},
         {paintOf(Biome::Forest, StructurePaint), 1.05f, 0, f(tone)}});
  }

  // The toy turns slowly to show itself.
  const double a = calm_ ? 0.6 : time_ * 0.5, tilt = 0.3;
  frame.roll[0] = {0, f(std::cos(a)), f(std::sin(a)), 0};
  frame.roll[1] = {f(std::cos(tilt)), f(std::sin(a) * std::sin(tilt)), f(-std::cos(a) * std::sin(tilt)), 0};
  frame.roll[2] = {f(-std::sin(tilt)), f(std::sin(a) * std::cos(tilt)), f(-std::cos(a) * std::cos(tilt)), 0};
  const auto radius = f(kBallRadius);
  frame.ball = {1.35f, radius, 8.6f, radius};
  const Vec4 ball{frame.ball.x, frame.ball.y, frame.ball.z, 0};
  frame.orbs.push_back({ball, {radius, radius, BallOrb, 1}, {1, 1, 1, 2}});
  buildCap({ball.x, ball.y, ball.z, 1}, frame);
  this->look(frame);
}

} // namespace voidroll::gpu
