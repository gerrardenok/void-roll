#include "AsciiRenderer.h"

#include <cstring>

#include "BallPattern.h"
#include "MathUtils.h"
#include "SceneLayout.h"

namespace voidroll {

const char* const kGlyphs = " .'`:,;-~_=+*^\"!|/\\<>()[]{}ilcoxsevnzaXYZOQ0KNMW#%&@$8B";

namespace {

constexpr int glyphIndex(char c) {
  constexpr const char* glyphs = " .'`:,;-~_=+*^\"!|/\\<>()[]{}ilcoxsevnzaXYZOQ0KNMW#%&@$8B";
  for (int i = 0; glyphs[i] != '\0'; i++) {
    if (glyphs[i] == c) return i;
  }
  return 0;
}

constexpr int kGlyphCount = 55;
constexpr int gDash = glyphIndex('-');
constexpr int gEquals = glyphIndex('=');
constexpr int gBar = glyphIndex('|');
constexpr int gSlash = glyphIndex('/');
constexpr int gHash = glyphIndex('#');
constexpr int gRight = glyphIndex('>');
constexpr int gLeft = glyphIndex('<');
constexpr int gJump = glyphIndex('^');
constexpr int gCross = glyphIndex('X');
constexpr int gMark = glyphIndex('!');
constexpr int gStar = glyphIndex('*');
constexpr int gPlus = glyphIndex('+');
constexpr int gDot = glyphIndex('.');

enum Biome { Wasteland, Canyon, City, Arches, Spikes, Ocean, Forest, Void };
enum ObstacleType { Pit, Wall, SlidingWall, Trapdoor, Beam, Riser, Boulder };

constexpr double kGlow = 0.13;
constexpr double kViewDistance = 125;
constexpr double kDepthStep = 1.02;
constexpr double kRoadHalf = 4;
constexpr double kNoLand = -400;
constexpr double kBallRadius = 0.78;
constexpr size_t kMaxParticles = 600;
// A road at least this much higher passes over the ball, a lower one stands beside.
constexpr double kOverhead = 4.5;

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

void AsciiRenderer::resize(
    int columns, int rows, double cellWidth, double cellHeight, const uint8_t* brightnessGlyphs) {
  columns_ = std::max(1, columns);
  rows_ = std::max(1, rows);
  cellWidth_ = cellWidth;
  cellHeight_ = cellHeight;
  std::copy_n(brightnessGlyphs, brightnessGlyphs_.size(), brightnessGlyphs_.begin());
  const auto count = static_cast<size_t>(columns_);
  top_.assign(count, rows_);
  lastHeight_.assign(count, 0);
  slabY_.assign(count * 4, 0);
  slabSlice_.assign(count * 4, 0);
}

void AsciiRenderer::reset() {
  particles_.clear();
  pending_.clear();
  yaw_ = 0;
  menuLift_ = 0;
  fresh_ = true;
}

void AsciiRenderer::emit(Burst burst, int count) {
  if (pending_.size() < 32) pending_.emplace_back(burst, std::clamp(count, 0, 200));
}

bool AsciiRenderer::render(const double* scene, size_t sceneLength, uint8_t* grid, size_t gridLength) {
  const size_t cells = static_cast<size_t>(columns_) * static_cast<size_t>(rows_);
  if (columns_ == 0 || gridLength != cells * 4 || !parse(scene, sceneLength)) return false;
  grid_ = grid;
  std::memset(grid_, 0, gridLength);
  time_ = header_[scene::Time];
  calm_ = header_[scene::ReducedMotion] != 0;
  if (header_[scene::Loading] != 0) {
    drawLoading();
  } else {
    updateCamera();
    drawWorld();
    drawSky();
    const bool ballVisible = header_[scene::Crashed] == 0 || header_[scene::Falling] != 0;
    if (!firstPerson_ && ballVisible) {
      const double side = (header_[scene::BallX] - cameraX_ + ballCenter_) * focal_ / back_;
      const double height = header_[scene::BallHeight];
      const double roadY = at(heights_, header_[scene::Distance]);
      const double y = horizon_ + cameraRoll_ * side -
          focal_ * (roadY + height + kBallRadius - cameraY_) / back_;
      const double dim =
          header_[scene::Falling] != 0 ? std::clamp(1 + height * 0.1, 0.1, 1.0) : 1.0;
      drawBall(centerX_ + side, y, kBallRadius * focal_ / back_, dim);
    }
    drawParticles();
  }
  for (size_t i = 0; i < cells; i++) grid_[i * 4 + 3] = 255;
  grid_ = nullptr;
  return true;
}

bool AsciiRenderer::parse(const double* data, size_t length) {
  using namespace scene;
  if (length < HeaderSize) return false;
  header_ = data;
  const auto count = [&](Header field) {
    return data[field] > 0 && data[field] < 100000 ? static_cast<size_t>(data[field]) : size_t{0};
  };
  const size_t metres = count(MetreCount), biomes = count(BiomeCount),
               obstacles = count(ObstacleCount), gates = count(GateCount),
               sparks = count(SparkCount), decks = count(DeckCount);
  const size_t needed = HeaderSize + metres * kMetreSize + biomes * kBiomeSize +
      obstacles * kObstacleSize + gates * kGateSize + sparks * kSparkSize + decks * kDeckSize;
  if (length < needed) return false;
  if (data[Loading] == 0 && (metres < 2 || biomes == 0)) return false;

  const double* p = data + HeaderSize;
  firstMetre_ = static_cast<int64_t>(data[FirstMetre]);
  for (auto* values : {&heights_, &lifts_, &curvatures_, &rails_}) {
    values->assign(p, p + metres);
    p += metres;
  }
  biomes_.clear();
  for (size_t i = 0; i < biomes; i++, p += kBiomeSize) {
    biomes_.push_back({static_cast<int>(p[0]), p[1], p[2]});
  }
  obstacles_.clear();
  for (size_t i = 0; i < obstacles; i++, p += kObstacleSize) {
    obstacles_.push_back(
        {static_cast<int>(p[0]), p[1], p[2], p[3] != 0, p[4], p[5], p[6], p[7], 0});
  }
  gates_.assign(p, p + gates);
  p += gates;
  sparks_.clear();
  for (size_t i = 0; i < sparks; i++, p += kSparkSize) sparks_.push_back({p[0], p[1]});
  decks_.resize(metres);
  for (auto& list : decks_) list.clear();
  for (size_t i = 0; i < decks; i++, p += kDeckSize) {
    const int64_t index = static_cast<int64_t>(p[0]) - firstMetre_;
    if (index >= 0 && index < static_cast<int64_t>(metres)) {
      decks_[static_cast<size_t>(index)].push_back({p[1], p[2], p[3], 0});
    }
  }
  return true;
}

double AsciiRenderer::at(const std::vector<double>& values, double z) const {
  const double local = std::clamp(
      z - static_cast<double>(firstMetre_), 0.0, static_cast<double>(values.size() - 1));
  const size_t i = std::min(static_cast<size_t>(local), values.size() - 2);
  return values[i] + (values[i + 1] - values[i]) * (local - static_cast<double>(i));
}

const std::vector<AsciiRenderer::Deck>& AsciiRenderer::decksAt(int64_t metre) const {
  static const std::vector<Deck> none;
  const int64_t i = metre - firstMetre_;
  return i >= 0 && i < static_cast<int64_t>(decks_.size()) ? decks_[static_cast<size_t>(i)] : none;
}

void AsciiRenderer::updateCamera() {
  const double dt = header_[scene::DeltaTime];
  const double d = header_[scene::Distance];
  const double width = columns_ * cellWidth_;
  const double height = rows_ * cellHeight_;
  const double free = header_[scene::FreeShare];
  const bool running = header_[scene::Running] != 0;
  const bool portrait = width < height;
  firstPerson_ = header_[scene::FirstPerson] != 0;
  waterTime_ = calm_ ? 0 : time_;

  focal_ = std::min(width * (portrait ? 0.74 : 0.6), height * 0.8);
  back_ = firstPerson_ ? 0.1 : 5 / zoom_;
  cameraS_ = d - back_;
  const double roadY = at(heights_, d);
  const double slope = (at(heights_, d + 9) - at(heights_, d - 3)) / 12;

  const double curve = at(curvatures_, d + 4);
  const double roll =
      calm_ ? 0 : std::clamp(-curve * 1.6, -0.07, 0.07) - header_[scene::Lean];
  cameraRoll_ += (roll - cameraRoll_) * std::min(1.0, dt * 4);
  // The menu covers the lower part, so the ball moves up into the free one.
  const double lift =
      free < 1 && !firstPerson_ ? 0.41 + 2.32 * focal_ / back_ / height - free * 0.64 : 0;
  menuLift_ += (lift - menuLift_) * (free < 1 ? std::min(1.0, dt * 7) : 1);
  zoom_ += ((header_[scene::CloseUp] != 0 ? 1.3 : 1) - zoom_) * std::min(1.0, dt * 6);
  const double rush =
      running && !calm_ ? std::clamp((header_[scene::Speed] - 11) / 16, 0.0, 1.0) : 0;
  rush_ += (rush - rush_) * std::min(1.0, dt * 3);
  focal_ *= 1 - 0.17 * rush_;

  const double jump = header_[scene::BallHeight];
  const double down = std::max(0.0, -slope);
  cameraY_ = roadY +
      (firstPerson_ ? 1.35 + down * 2 + std::max(jump, -3.0)
                    : 3.1 + down * 10 + std::max(0.0, jump) * 0.38);
  horizon_ = height * ((firstPerson_ ? 0.47 : 0.41) - menuLift_) +
      focal_ * slope * (slope < 0 ? 0.4 : 0.75);
  cameraX_ = header_[scene::BallX] * (firstPerson_ ? 1 : 0.72);
  centerX_ = width / 2;
  planetElevation_ = (portrait ? 0.25 : 0.2) * height / focal_;
  planetRadius_ = std::min(0.34, planetElevation_ * 0.62);
  if (!fresh_) yaw_ += (d - lastDistance_) * at(curvatures_, d) * 0.4;
  lastDistance_ = d;
  fresh_ = false;

  // Dust rushes past at speed.
  const bool rolling = running && header_[scene::Crashed] == 0;
  if (rolling && rush_ > 0.12 && random() < rush_ * dt * 70) emit(Burst::Dust, 1);
}

void AsciiRenderer::drawWorld() {
  // The camera looks into the bend before the ball gets there.
  double look = 0, sum = 0;
  for (int z = 0; z < 22; z++) {
    sum += at(curvatures_, header_[scene::Distance] + z) * 0.62;
    look += sum;
  }
  turn_ = -look / 22 * 0.55;
  double angle = turn_;
  const double nearest = firstPerson_ ? 0.75 : 1.25;
  double center = -angle * back_ * 0.6 + angle * nearest;
  ballCenter_ = 0;
  bool ballPlaced = false;

  std::fill(top_.begin(), top_.end(), rows_);
  std::fill(lastHeight_.begin(), lastHeight_.end(), -99);
  std::fill(slabSlice_.begin(), slabSlice_.end(), -9);
  sliceNumber_ = 0;
  voidAhead_ = std::any_of(biomes_.begin(), biomes_.end(), [&](const BiomeSpan& b) {
    return b.biome == Void && b.to > cameraS_ - 30 && b.from < cameraS_ + 420;
  });

  double previous = nearest / kDepthStep;
  for (double z = nearest; z < kViewDistance; previous = z, z *= kDepthStep) {
    Slice slice{};
    slice.z = z;
    slice.dz = z - previous;
    slice.s = cameraS_ + z;
    slice.curvature = at(curvatures_, slice.s);
    if (z > back_) angle += slice.curvature * 0.62 * slice.dz;
    angle = std::clamp(angle, -1.5, 1.5);
    center += angle * slice.dz;
    if (!ballPlaced && z >= back_) {
      ballCenter_ = center;
      ballPlaced = true;
    }
    slice.center = center;
    prepareSlice(slice);
    drawSlice(slice);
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
  slice.metre = static_cast<int64_t>(std::floor(s * 1.0001));
  slice.crossLine =
      std::abs(s / 3 - roundHalfUp(s / 3)) * 3 < std::max(0.07, slice.dz * 0.55);
  slice.wideBand = positiveMod(slice.metre, 12) < 6;
  slice.pool = 0.34 * std::exp(-(s - d - 3) * (s - d - 3) / 70);
  edge_ = 4 + std::max(0.4, slice.cellWidth * 1.1);

  size_t b = 0;
  while (b + 1 < biomes_.size() && biomes_[b].to < s) b++;
  const BiomeSpan& span = biomes_[b];
  biome_ = span.biome;
  biomeShare_ =
      smoothstep(span.from, span.from + 45, s) * (1 - smoothstep(span.to - 45, span.to, s));
  railNow_ = s < 0 || at(rails_, std::floor(s)) != 0;

  const double half = slice.dz / 2 + 0.35;
  arch_ = biome_ == Arches && biomeShare_ > 0.05 && std::abs(s - roundHalfUp(s / 11) * 11) < half;
  gate_ = std::any_of(
      gates_.begin(), gates_.end(), [&](double z) { return std::abs(z - s) < half + 0.3; });

  active_.clear();
  shadows_.clear();
  beam_ = false;
  slice.arrows = false;
  for (Obstacle& o : obstacles_) {
    if (o.type == Beam) {
      if (std::abs(o.liveZ - s) < slice.dz / 2 + 0.22 && d < o.liveZ + 0.5) beam_ = true;
      continue;
    }
    const double speed = header_[scene::Speed];
    if (o.full && s > o.z - speed * 0.4 && s < o.z - speed * 0.12) slice.arrows = true;
    if (s >= o.liveZ && s <= o.liveZ + std::max(o.length, slice.dz)) {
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
    const auto& before = decksAt(static_cast<int64_t>(std::floor(s - slice.dz - 1)));
    pillar_ = std::none_of(before.begin(), before.end(), [&](const Deck& q) {
      return q.height - y0 >= kOverhead && q.left < 6 && q.right > -6 &&
          std::any_of(overDecks_.begin(), overDecks_.end(), [&](const Deck& o) {
               return std::abs(q.height - o.height) < 3;
             });
    });
  }
  sliceNumber_++;
}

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

AsciiRenderer::Ground AsciiRenderer::groundAt(double u, double s) {
  Ground ground;
  const double side = std::abs(u);
  if (side <= kRoadHalf) {
    for (const Obstacle* o : active_) {
      if (u <= o->left || u >= o->right) continue;
      ground.obstacleType = o->type;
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
    return ground;
  }
  if (pillar_ && side > 5.3 && side < 6.3) {
    for (const Deck& o : overDecks_) {
      if (u > o.left && u < o.right) return {o.above - 0.9, -1, 2};
    }
  }
  double top = -1e9;
  for (const Deck& o : sideDecks_) {
    if (u > o.left && u < o.right) top = std::max(top, o.above);
  }
  const double land = sceneryAt(u, s) - liftNow_;
  return top > land ? Ground{top, -1, 1} : Ground{land, -1, 0};
}

void AsciiRenderer::drawSlice(const Slice& slice) {
  double nextHeight = 0;
  bool hasNext = false;
  for (int c = 0; c < columns_; c++) {
    const auto column = static_cast<size_t>(c);
    const double px = (c + 0.5) * cellWidth_ - centerX_;
    const double u = px * slice.z / focal_ + cameraX_ - slice.center;
    const Ground ground = groundAt(u, slice.s);
    const double h = ground.height;
    const double tilt = horizon_ + cameraRoll_ * px;
    const int top = top_[column];
    const bool isFace = h > lastHeight_[column] + 0.35;
    lastHeight_[column] = h;
    const double neighbour = nextHeight;
    const double* neighbourHeight = hasNext ? &neighbour : nullptr;
    nextHeight = h;
    hasNext = true;

    if ((arch_ || gate_) && std::abs(u) < 5.4) drawArch(slice, c, u, tilt);
    drawOverhead(slice, c, u, tilt);
    if (beam_ && std::abs(u) < 4.4) drawBeam(slice, c, u, tilt);

    const double first = std::ceil((tilt - (slice.roadY + h) * slice.scale) / cellHeight_ - 0.5);
    if (top <= 0 || first >= top) continue;
    const int from = std::max(0, static_cast<int>(first));
    top_[column] = from;

    const Cell base = surface(slice, ground, u, neighbourHeight);
    const double side = std::abs(u);
    const bool lit = side < edge_ && (base.tint != 0 || h > 0.02);
    const double fog = lit ? std::sqrt(std::sqrt(slice.fog)) : slice.fog;
    for (int r = from; r < top; r++) {
      const size_t index = static_cast<size_t>(r) * static_cast<size_t>(columns_) + column;
      if (filled(index)) continue;
      Cell cell = base;
      if (isFace) {
        const double wallY = (tilt - (r + 0.5) * cellHeight_) / slice.scale - slice.roadY;
        if (!face(slice, ground, u, wallY, cell)) continue;
      } else if (side > 4.4 && h < -6) {
        cell.brightness *= std::clamp(1 + (h + 6) * 0.16, 0.35, 1.0);
      }
      put(index, mix(kGlow, cell.brightness, fog), cell.tint * fog, slice.z > 70 ? 0 : cell.glyph);
    }
  }
}

void AsciiRenderer::drawArch(const Slice& slice, int column, double u, double tilt) {
  const int from = std::max(
      0, static_cast<int>(std::ceil((tilt - (slice.roadY + 6.4) * slice.scale) / cellHeight_ - 0.5)));
  const int to = std::min(
      top_[static_cast<size_t>(column)],
      static_cast<int>(std::ceil((tilt - (slice.roadY + 5.5) * slice.scale) / cellHeight_ - 0.5)));
  for (int r = from; r < to; r++) {
    const size_t index = static_cast<size_t>(r) * static_cast<size_t>(columns_) + static_cast<size_t>(column);
    if (filled(index)) continue;
    // A gate is a checkered flag, an arch is plain.
    const double checker = isOdd(std::floor(u * 2) + r) ? 0.95 : 0.4;
    put(index, mix(kGlow, gate_ ? checker : 0.62, slice.fog), gate_ ? 0.9 * slice.fog : 0,
        gate_ ? 0 : gEquals);
  }
}

void AsciiRenderer::drawOverhead(const Slice& slice, int column, double u, double tilt) {
  const int top = top_[static_cast<size_t>(column)];
  for (const Deck& o : overDecks_) {
    if (u <= o.left || u >= o.right) continue;
    const size_t slab = static_cast<size_t>(column) * 4 +
        static_cast<size_t>(std::clamp(std::floor(o.above / 8), 0.0, 3.0));
    const double under = tilt - (slice.roadY + o.above - 1) * slice.scale;
    // A bright front edge first, then the dark underside.
    const bool front = slabSlice_[slab] != sliceNumber_ - 1;
    const double start = front ? tilt - (slice.roadY + o.above + 0.5) * slice.scale : slabY_[slab];
    const int from = std::max(0, static_cast<int>(std::ceil(start / cellHeight_ - 0.5)));
    const int end = static_cast<int>(std::ceil(under / cellHeight_ - 0.5));
    const int to = std::min(top, front ? std::max(end, from + 1) : end);
    slabY_[slab] = under;
    slabSlice_[slab] = sliceNumber_;
    for (int r = from; r < to; r++) {
      const size_t index = static_cast<size_t>(r) * static_cast<size_t>(columns_) + static_cast<size_t>(column);
      if (filled(index)) continue;
      double light = 0.1 + (isOdd(std::floor(u) + std::floor(slice.s)) ? 0.07 : 0);
      int glyph = 0;
      if (front) {
        light = r == from ? 1 : isOdd(std::floor(u * 1.4)) ? 0.75 : 0.45;
        glyph = r == from ? gEquals : gHash;
      }
      put(index, mix(kGlow, light, slice.fog), 0, glyph);
    }
  }
}

void AsciiRenderer::drawBeam(const Slice& slice, int column, double u, double tilt) {
  const int from = std::max(
      0, static_cast<int>(std::ceil((tilt - (slice.roadY + 2.6) * slice.scale) / cellHeight_ - 0.5)));
  const int end =
      static_cast<int>(std::ceil((tilt - (slice.roadY + 1.9) * slice.scale) / cellHeight_ - 0.5));
  const int to = std::min(top_[static_cast<size_t>(column)], std::max(from + 1, end));
  for (int r = from; r < to; r++) {
    const size_t index = static_cast<size_t>(r) * static_cast<size_t>(columns_) + static_cast<size_t>(column);
    if (filled(index)) continue;
    const bool border = r == from || r == to - 1;
    put(index, border ? 1 : isOdd(std::floor(u * 2.2)) ? 0.8 : 0.25, 1, border ? gEquals : gCross);
  }
}

AsciiRenderer::Cell AsciiRenderer::roadSurface(const Slice& slice, double u) const {
  const double d = header_[scene::Distance];
  const double s = slice.s;
  const double side = std::abs(u);
  const double line = std::max(0.055, slice.cellWidth * 0.55);
  Cell cell{};
  cell.brightness = (slice.wideBand ? 0.12 : 0.035) +
      (hashPair(std::floor(u * 4), std::floor(s * 4)) - 0.5) * 0.05 +
      slice.pool * (1 - side / 5) * (firstPerson_ ? 0.6 : 0.45);
  if (slice.crossLine && slice.z < 48) {
    cell.brightness += 0.17;
    cell.glyph = gDash;
  }
  if (std::abs(side - 2) < line && slice.z < 60) {
    cell.brightness += 0.26;
    cell.glyph = gBar;
  }
  if (side < line && positiveMod(slice.metre, 6) < 3) {
    cell.brightness += 0.5;
    cell.glyph = gBar;
  }
  for (const Obstacle& o : obstacles_) {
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
  if (slice.arrows && (slice.metre & 1) != 0 && side < 3.6 && slice.z < 60) {
    cell = {0.95, 1, gJump};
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
    const Slice& slice, const Ground& ground, double u, const double* nextHeight) const {
  const double h = ground.height;
  const double slope = nextHeight == nullptr ? 0 : (*nextHeight - h) / slice.cellWidth;
  const double shade = slope / (1 + std::abs(slope));
  double light = 0.3 - 0.24 * shade;
  if (biome_ == City && h < -9.5) light = slice.crossLine ? 0.12 : 0.03;
  else light += (noise(u * 0.9, slice.s * 0.9) - 0.5) * 0.22;
  light *= 0.95;
  if (gate_ || (arch_ && h == 6.4)) light = 0.8;
  if (biome_ == Forest) {
    light = h > -0.9 ? 0.42 - 0.34 * shade : 0.07 + 0.06 * noise(u * 1.4, slice.s * 1.4);
  }
  if (biome_ == Ocean) light = h > -2.7 ? 0.85 : light * 0.7 + (h + 7) * 0.05;
  return {light * 0.72, 0, 0};
}

AsciiRenderer::Cell AsciiRenderer::surface(
    const Slice& slice, const Ground& ground, double u, const double* nextHeight) const {
  const double side = std::abs(u);
  if (side <= kRoadHalf) {
    if (ground.height < -1) return {0, 0, 0};
    if (ground.height > 0.02) return {0.5, 0.75, gHash};
    return roadSurface(slice, u);
  }
  if (side < edge_) {
    // White and raised is a solid rail, colored and flat is an open edge.
    const bool on = positiveMod(slice.metre >> 1, 2) == 1;
    int glyph = railNow_ ? (on ? gHash : gEquals) : (on ? gBar : gMark);
    if (on && std::abs(slice.curvature) > 0.009) glyph = slice.curvature > 0 ? gRight : gLeft;
    return {on ? 1 : 0.6, railNow_ ? 0.0 : 1.0, glyph};
  }
  if (ground.deck == 2) return {0.7, 0, gBar};
  if (ground.deck == 1) return {0.26 + (slice.crossLine ? 0.14 : 0), 0, gEquals};
  return land(slice, ground, u, nextHeight);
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
      cell.brightness = rim || bright ? 1 : 0.34;
      cell.tint = rim || bright ? 1 : 0.5;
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
      const double window = std::floor(u * 2.1) + std::floor(s * 2.1);
      const double lamp =
          hashPair(window * 7 + floorNumber, std::floor(s / 9) * 31 + (u < 0 ? 5 : 0));
      const bool roof = wallY > h - 0.35;
      const bool on = lamp > 0.72 && isOdd(floorNumber) && isOdd(window);
      const double wall = 0.06 + 0.05 * (std::sin(u * 9) * 0.5 + 0.5);
      cell.brightness = roof ? 0.7 : on ? 0.34 + lamp * 0.26 : wall;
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
      cell.brightness += 0.1 + (noise(u * 1.3 + s, wallY * 0.8) - 0.5) * 0.25;
  }
  return true;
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
        const size_t index = static_cast<size_t>(r) * static_cast<size_t>(columns_) + static_cast<size_t>(c);
        if (e < 1.12 && !filled(index)) put(index, e > 0.62 ? 1 : px < x ? 0.95 : 0.45, 0, 0);
      }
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

void AsciiRenderer::drawSky() {
  for (int c = 0; c < columns_; c++) {
    const double px = (c + 0.5) * cellWidth_ - centerX_;
    const double tilt = horizon_ + cameraRoll_ * px;
    const double angle = px / focal_ + yaw_ + turn_ * 0.4;
    for (int r = 0; r < rows_; r++) {
      const size_t index = static_cast<size_t>(r) * static_cast<size_t>(columns_) + static_cast<size_t>(c);
      if (filled(index)) continue;
      const Cell cell = skyAt(angle, (tilt - (r + 0.5) * cellHeight_) / focal_);
      put(index, cell.brightness, 0, cell.glyph);
    }
  }
}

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
      const size_t index = static_cast<size_t>(r) * static_cast<size_t>(columns_) + static_cast<size_t>(c);
      if (q > 1.03) {
        // A dark outline separates the ball from the road.
        put(index, 0.015, 0, 0);
        continue;
      }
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

void AsciiRenderer::drawParticles() {
  const double d = header_[scene::Distance];
  const double x = header_[scene::BallX];
  const double speed = header_[scene::Speed];
  const double road = at(heights_, d);
  const double y = road + header_[scene::BallHeight] + 0.6;
  const auto spread = [&] { return random() - 0.5; };
  for (const auto& [burst, count] : pending_) {
    for (int i = 0; i < count && particles_.size() < kMaxParticles; i++) {
      Particle p{d, x, y, 0, 0, 0, 9, 0, 1, 1 + static_cast<int>(random() * (kGlyphCount - 1))};
      switch (burst) {
        case Burst::Spark:
          p.vs = speed + spread() * 8;
          p.vx = spread() * 7;
          p.vy = 2 + random() * 4;
          p.life = 0.5;
          break;
        case Burst::Debris:
          p.x += spread() * 1.2;
          p.vs = spread() * 9 - 2;
          p.vx = spread() * 11;
          p.vy = random() * 8;
          p.life = 0.7 + random() * 0.9;
          p.tint = -1;
          break;
        case Burst::RailSparks:
          p.vs = speed * 0.6;
          p.vx = (x > 0 ? -1 : 1) * random() * 3;
          p.vy = random() * 3;
          p.life = 0.35;
          p.tint = 1;
          break;
        case Burst::Dust:
          p.s = d + 9 + random() * 9;
          p.x = (random() < 0.5 ? -1 : 1) * (7 + random() * 7);
          p.y = at(heights_, d + 14) + 0.3 + random() * 7;
          p.vs = -speed * 0.35;
          p.gravity = 0;
          p.life = 0.42;
          p.glyph = gBar;
          break;
        case Burst::Confetti:
          p.s = d + 3 + random() * 9;
          p.x = spread() * 9;
          p.y = road + 1 + random() * 3;
          p.vs = speed + spread() * 5;
          p.vx = spread() * 7;
          p.vy = 4 + random() * 7;
          p.gravity = 6;
          p.life = 1 + random() * 1.6;
          p.tint = std::floor(random() * 3) - 1;
          break;
      }
      particles_.push_back(p);
    }
  }
  pending_.clear();

  const double dt = header_[scene::DeltaTime];
  for (Particle& p : particles_) {
    p.life -= dt;
    if (p.life <= 0) continue;
    p.vy -= p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.s += p.vs * dt;
    const double ground = at(heights_, p.s) + 0.05;
    if (p.y < ground && std::abs(p.x) < kRoadHalf) {
      p.y = ground;
      p.vy *= -0.45;
    }
    const double z = p.s - cameraS_;
    if (z < 0.8) continue;
    const double px = (p.x - cameraX_ + ballCenter_ * z / back_) * focal_ / z;
    const double c = std::floor((centerX_ + px) / cellWidth_);
    const double r =
        std::floor((horizon_ + cameraRoll_ * px - (p.y - cameraY_) * focal_ / z) / cellHeight_);
    if (c < 0 || c >= columns_ || r < 0 || r >= rows_) continue;
    put(static_cast<size_t>(r) * static_cast<size_t>(columns_) + static_cast<size_t>(c),
        std::min(1.0, p.life * 1.6), p.tint, p.glyph);
  }
  particles_.erase(
      std::remove_if(
          particles_.begin(), particles_.end(), [](const Particle& p) { return p.life <= 0; }),
      particles_.end());
}

void AsciiRenderer::drawLoading() {
  const double dt = header_[scene::DeltaTime];
  const double width = columns_ * cellWidth_, height = rows_ * cellHeight_;
  focal_ = width * 0.74;
  planetRadius_ = 1e-4;
  planetElevation_ = 0.3;
  voidAhead_ = false;
  progress_ += (header_[scene::Progress] - progress_) * std::min(1.0, dt * 9);
  if (!calm_) rotate(loadingRoll_, dt * 1.5, dt * 0.35);
  const double x = width / 2, y = height * 0.46;
  const double radius = std::min(width * 0.25, height * 0.2);
  for (int r = 0; r < rows_; r++) {
    for (int c = 0; c < columns_; c++) {
      const Cell cell = skyAt(
          (c * cellWidth_ - x) / focal_ + (calm_ ? 0 : time_ * 0.01),
          (height * 0.8 - r * cellHeight_) / focal_);
      put(static_cast<size_t>(r) * static_cast<size_t>(columns_) + static_cast<size_t>(c),
          cell.brightness, 0, cell.glyph);
    }
  }
  drawLoadingRing(x, y, radius, false);
  drawBall(x, y, radius, 1);
  drawLoadingRing(x, y, radius, true);
}

// The ring around the ball is the progress bar.
void AsciiRenderer::drawLoadingRing(double x, double y, double radius, bool front) {
  for (int n = 0; n < 420; n++) {
    const double share = n / 420.0;
    const double angle = share * 2 * kPi - kPi / 2;
    const double sn = std::sin(angle), cs = std::cos(angle);
    if ((sn > 0) != front) continue;
    for (int w = 0; w < 3; w++) {
      const double q = radius * (1.5 + w * 0.11);
      const double c = std::floor((x + cs * q) / cellWidth_);
      const double r = std::floor((y + sn * q * 0.3 - cs * q * 0.2) / cellHeight_);
      if (c < 0 || c >= columns_ || r < 0 || r >= rows_) continue;
      const bool done = share <= progress_;
      put(static_cast<size_t>(r) * static_cast<size_t>(columns_) + static_cast<size_t>(c),
          done ? 0.75 + 0.25 * sn : 0.16, done ? 1 : 0, 0);
    }
  }
}

void AsciiRenderer::put(size_t index, double brightness, double tint, int glyph) {
  const auto level = static_cast<int>(std::clamp(brightness, 0.0, 1.0) * 255);
  uint8_t* cell = grid_ + index * 4;
  cell[0] = glyph != 0 ? static_cast<uint8_t>(glyph | 0x80)
                       : brightnessGlyphs_[static_cast<size_t>(level)];
  cell[1] = static_cast<uint8_t>(std::max(1, level));
  cell[2] = static_cast<uint8_t>(tint < 0 ? 128 - tint * 127 : tint * 127);
}

} // namespace voidroll
