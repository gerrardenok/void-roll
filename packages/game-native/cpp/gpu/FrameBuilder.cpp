#include "FrameBuilder.h"

#include <algorithm>
#include <cmath>

#include "../BallPattern.h"
#include "../MathUtils.h"

namespace voidroll::gpu {

namespace {

constexpr double kArchStep = 11;
constexpr double kOverhead = 4.5;

float f(double value) {
  return static_cast<float>(value);
}

} // namespace

void FrameBuilder::resize(double width, double height) {
  width_ = width;
  height_ = height;
  // The camera keeps the ball a little away from the edge of a menu, by the size of a character.
  constexpr int kColumns = 124;
  const std::array<uint8_t, 256> glyphs{};
  const double cell = width / kColumns;
  AsciiRenderer::resize(
      kColumns, static_cast<int>(std::ceil(height / (cell * 1.35))), cell, cell * 1.35, glyphs.data());
}

bool FrameBuilder::build(const double* scene, size_t length, const Look& look, Frame& frame) {
  if (!parse(scene, length)) return false;
  frame.boxes.clear();
  frame.orbs.clear();
  frame.props.clear();
  frame.blockers.fill({});
  frame.blockerInfo.fill({});
  frame.arrows = {};
  frame.arches = {};
  frame.pattern = static_cast<int>(header_[scene::BallPattern]);
  frame.darkSecond = header_[scene::DarkSecondColor] != 0;
  time_ = header_[scene::Time];
  calm_ = header_[scene::ReducedMotion] != 0;
  holiday_ = header_[scene::Holiday] != 0;
  // The classic look has one color for all locations.
  const Vec4 &first = look.colors[0], &other = look.colors[kPaints * 2];
  const bool colored = first.x != other.x || first.y != other.y || first.z != other.z;
  frame.decor = {holiday_ ? 1.0f : 0.0f, colored ? 1.0f : 0.0f, 0, 0};
  frame.snowfall = holiday_ && !calm_;
  frame.world = header_[scene::Loading] != 1;
  if (header_[scene::Loading] == 2) {
    buildGreeting(look, frame);
    return true;
  }
  if (!frame.world) {
    buildLoading(look, frame);
    return true;
  }
  updateCamera();
  turnCamera();
  buildTrack(frame);
  frame.arches.z = f(fast_);
  frame.arches.w = f(time_);
  frame.calm = f(1 - 0.35 * fast_);
  // A row that moves further than to the next one in a frame would seem to blink.
  frame.rowGap = f(header_[scene::Speed] / 60 * 0.75);
  buildRails(frame);
  buildArches(frame);
  buildObstacles(frame);
  buildDecks(frame);
  buildScenery(look, frame);
  buildOrbs(look, frame);
  this->look(frame);
  return true;
}

// The same numbers as in AsciiRenderer::updateCamera, but as a matrix wants them.
void FrameBuilder::look(Frame& frame) const {
  frame.lens = {
      f(2 * focal_ / width_), f(2 * focal_ / height_), f(1 - 2 * horizon_ / height_), 0};
  // The ball keeps its place on the screen when the view leans.
  const double size = std::sqrt(1 + cameraRoll_ * cameraRoll_);
  Vec4 around;
  if (frame.world && !firstPerson_) {
    const double d = header_[scene::Distance];
    around.x = f((header_[scene::BallX] - cameraX_) / back_);
    around.y = f((at(heights_, d) + kBallRadius - cameraY_) / back_);
  }
  frame.tilt = {f(1 / size), f(cameraRoll_ / size), around.x, around.y};
  frame.eye = {f(cameraX_), f(cameraY_), f(cameraS_), f(static_cast<double>(firstMetre_))};
  frame.clock = {f(std::fmod(time_, 1000)), f(frame.metres), f(std::fmod(waterTime_, 1000)), 0};
  frame.skyView = {
      f(width_ / focal_), f(height_ / focal_), f(horizon_ / height_),
      holiday_ && frame.decor.y > 0 ? 1.0f : 0.0f};
  frame.planets = {
      f(std::remainder(yaw_ + turn_ * 0.4, 2 * kPi)), f(planetRadius_), f(planetElevation_), 0};
  // The sky of the void opens before the ball comes to its edge.
  double deep = 0;
  for (const BiomeSpan& span : biomes_) {
    if (!frame.world || span.biome != Biome::Void) continue;
    deep = std::max(deep, smoothstep(span.from - 110, span.from - 10, cameraS_) *
        (1 - smoothstep(span.to - 60, span.to + 20, cameraS_)));
  }
  frame.stars = {f(std::fmod(time_, 2 * kPi)), calm_ ? 1.0f : 0.0f, f(focal_ * 1080 / width_),
                 f(frame.decor.y > 0 ? deep : -deep)};
}

void FrameBuilder::buildLoading(const Look& look, Frame& frame) {
  const double dt = header_[scene::DeltaTime];
  rollLoadingBall(dt);
  const double* roll = loadingRoll_.data();
  for (size_t i = 0; i < 3; i++) {
    frame.roll[i] = {f(roll[i * 3]), f(roll[i * 3 + 1]), f(roll[i * 3 + 2]), 0};
  }
  // The ball stands five metres away and has its size in the middle of the screen.
  const double radius = std::min(width_ * 0.25, height_ * 0.2);
  constexpr double kDistance = 5;
  focal_ = radius * kDistance / kBallRadius;
  horizon_ = height_ * 0.46;
  cameraRoll_ = 0;
  cameraX_ = cameraY_ = cameraS_ = 0;
  firstMetre_ = 0;
  waterTime_ = 0;
  voidAhead_ = false;
  planetRadius_ = 1e-4;
  planetElevation_ = 0.3;
  yaw_ = calm_ ? 0 : time_ * 0.01;
  turn_ = 0;
  frame.metres = 2;
  frame.track.fill({});
  frame.ball = {};
  frame.calm = 1;
  this->look(frame);
  frame.skyView = {f(1 / 0.74), f(height_ / width_ / 0.74), 0.8f, 0};
  yaw_ = 0;
  const auto r = static_cast<float>(kBallRadius);
  const bool toy = frame.pattern == kToyPattern;
  frame.orbs.push_back({{0, 0, kDistance, 1}, {r, r, BallOrb, 1}, {1, 1, 1, toy ? 2.0f : 1.0f}});
  if (toy) {
    // Its side is turned to the player a little, so the cap is seen.
    turnToy(calm_ ? 0 : time_ * 1.3, 0.45, frame);
    buildCap({0, 0, kDistance, 1}, frame);
  }
  constexpr int kBeads = 60;
  for (int i = 0; i < kBeads; i++) {
    const double share = static_cast<double>(i) / kBeads;
    const double angle = share * 2 * kPi - kPi / 2;
    const double sn = std::sin(angle), cs = std::cos(angle);
    const bool done = share <= progress_;
    const Vec4& tone = done ? look.danger : look.second;
    frame.orbs.push_back(
        {{f(cs * kBallRadius * 1.6), f((-sn * 0.3 + cs * 0.2) * kBallRadius * 1.6),
          f(kDistance - sn), 1},
         {0.05f, 0.05f, SplinterOrb, f(done ? 0.8 + 0.2 * sn : 0.2)}, tone});
  }
}

int FrameBuilder::biomeAt(double s) const {
  size_t b = 0;
  while (b + 1 < biomes_.size() && biomes_[b].to < s) b++;
  return std::clamp(biomes_[b].biome, 0, 7);
}

double FrameBuilder::shareAt(double s) const {
  size_t b = 0;
  while (b + 1 < biomes_.size() && biomes_[b].to < s) b++;
  const BiomeSpan& span = biomes_[b];
  return smoothstep(span.from, span.from + 45, s) * (1 - smoothstep(span.to - 45, span.to, s));
}

float FrameBuilder::paintAt(double s, Paint paint) const {
  return static_cast<float>(biomeAt(s) * kPaints + paint);
}

// Where the middle of the road goes. The camera moves between metres, so the bend is counted
// from the camera, and the metres themselves stay in their places.
void FrameBuilder::buildTrack(Frame& frame) {
  const auto metres = std::min(heights_.size(), kTrack);
  frame.metres = static_cast<int>(metres);
  const double start = -turn_ * back_ * 0.6;
  double angle = turn_, center = 0, z = 0;
  for (size_t i = 0; i < metres; i++) {
    const double s = static_cast<double>(firstMetre_) + static_cast<double>(i);
    const double wanted = s - cameraS_;
    // Behind the camera the road goes on straight, and the sum below begins at the camera.
    const double behind = turn_ * std::min(wanted, 0.0);
    if (wanted > 0) {
      while (z < wanted - 1e-9) {
        // A step ends exactly at the ball, where the bend begins, and the way goes along the middle
        // of the turn. Otherwise the sum depends on where the camera stands between two metres, and
        // everything far away trembles from side to side.
        double step = std::min(0.25, wanted - z);
        const bool bends = z >= back_ - 1e-9;
        if (!bends) step = std::min(step, back_ - z);
        const double before = angle;
        if (bends) angle += at(curvatures_, cameraS_ + z + step / 2) * 0.62 * step;
        angle = std::clamp(angle, -1.5, 1.5);
        center += (before + angle) / 2 * step;
        z += step;
      }
    }
    frame.track[i] = {
        f(heights_[i]), f(lifts_[i]), f(start + center + behind),
        f(biomeAt(s + 0.5) + shareAt(s) * 0.98)};
  }
}

void FrameBuilder::buildRails(Frame& frame) {
  const auto first = static_cast<int64_t>(std::floor(cameraS_ - 1));
  for (int64_t metre = std::max(first, firstMetre_); metre < first + 132; metre++) {
    const auto i = static_cast<size_t>(metre - firstMetre_);
    if (i + 1 >= static_cast<size_t>(frame.metres)) break;
    const auto s = static_cast<double>(metre);
    const bool rail = metre < 0 || rails_[i] != 0;
    const float bottom = -1.1f, top = rail ? 0.55f : 0.02f;
    const Vec4 paint{paintAt(s + 0.5, EdgePaint), 1, rail ? 0.0f : 1.0f, 0};
    const Vec4 along{f(s), f(s + 1), RailBox, 0};
    frame.boxes.push_back({{-4.42f, -4, bottom, top}, along, paint});
    frame.boxes.push_back({{4, 4.42f, bottom, top}, along, paint});
  }
}

void FrameBuilder::buildArches(Frame& frame) {
  const auto gate = [&](double s, double thick, BoxKind kind, float danger) {
    const Vec4 along{f(s - thick / 2), f(s + thick / 2), static_cast<float>(kind), 0};
    const Vec4 paint{paintAt(s, StructurePaint), 1, danger, 0};
    const Vec4 legs{paintAt(s, StructurePaint), 1, 0, 0};
    const Vec4 legsAlong{along.x, along.y, PlainBox, 0};
    frame.boxes.push_back({{-5.4f, -4.6f, -9, 5.5f}, legsAlong, legs});
    frame.boxes.push_back({{4.6f, 5.4f, -9, 5.5f}, legsAlong, legs});
    frame.boxes.push_back({{-5.6f, 5.6f, 5.5f, 6.4f}, along, paint});
  };
  bool any = false;
  for (double s = std::ceil((cameraS_ + kNear) / kArchStep) * kArchStep; s < cameraS_ + kFar;
       s += kArchStep) {
    if (biomeAt(s) != Arches || shareAt(s) <= 0.05) continue;
    if (!any) frame.arches.x = f(s - 1);
    frame.arches.y = f(s + 1);
    any = true;
    gate(s, 0.9, PlainBox, 0);
  }
  for (const double s : gates_) gate(s, 0.7, CheckerBox, 0.9f);
}

void FrameBuilder::buildObstacles(Frame& frame) {
  const double d = header_[scene::Distance];
  const double speed = header_[scene::Speed];
  size_t blockers = 0;
  const auto block = [&](const Obstacle& o, double from, double to, double height, bool pit) {
    if (blockers == kBlockers) return;
    frame.blockers[blockers] = {f(o.left), f(o.right), f(from), f(to)};
    frame.blockerInfo[blockers++] = {f(height), pit ? 1.0f : 0.0f, 0, 0};
  };
  for (const Obstacle& o : obstacles_) {
    const double from = o.liveZ, to = o.liveZ + std::max(o.length, 0.3);
    if (to < cameraS_ + kNear || from > cameraS_ + kFar) continue;
    const float edge = paintAt(from, EdgePaint);
    if (o.full && speed > 0 && d < o.z && frame.arrows.y == 0) {
      frame.arrows = {f(o.z - speed * 0.4), f(o.z - speed * 0.12), 0, 0};
    }
    if (o.type == Beam) {
      if (d >= o.liveZ + 0.5) continue;
      const Vec4 along{f(from - 0.2), f(from + 0.2), ObstacleBox, 0};
      const Vec4 paint{edge, 1.1f, 1, 0};
      frame.boxes.push_back({{-4.4f, 4.4f, 1.9f, 2.6f}, along, paint});
      frame.boxes.push_back({{-4.75f, -4.4f, -1, 2.6f}, along, paint});
      frame.boxes.push_back({{4.4f, 4.75f, -1, 2.6f}, along, paint});
      continue;
    }
    if (o.isPit()) {
      if (o.right - o.left > 0.3) {
        frame.boxes.push_back(
            {{f(o.left), f(o.right), -9, -0.01f}, {f(from), f(to), PitBox, 0}, {edge, 1, 0, 0}});
      }
      block(o, from, to, 0, true);
      continue;
    }
    // What is passed sinks, so that it does not hide the ball.
    const double shown = o.height * std::clamp(1 - (d - to - 0.2) * 1.3, 0.0, 1.0);
    if (o.type == Boulder) {
      const double radius = (o.right - o.left) / 2;
      frame.orbs.push_back(
          {{f((o.left + o.right) / 2), 0, f((from + to) / 2), 0},
           {f(radius), f(shown), BoulderOrb, 1}, {}});
    } else {
      frame.boxes.push_back(
          {{f(o.left), f(o.right), -0.1f, f(std::max(shown, 0.03))},
           {f(from), f(to), ObstacleBox, 0}, {edge, 1.25f, 1, 0}});
    }
    if (shown > 0.05) block(o, from, to, shown, false);
  }
}

void FrameBuilder::buildDecks(Frame& frame) {
  for (size_t i = 0; i < decks_.size(); i++) {
    const double s = static_cast<double>(firstMetre_) + static_cast<double>(i);
    if (s < cameraS_ + kNear || s > cameraS_ + kFar) continue;
    for (const Deck& deck : decks_[i]) {
      const bool over = deck.height - heights_[i] > kOverhead;
      frame.boxes.push_back(
          {{f(deck.left), f(deck.right), f(deck.height - 1), f(deck.height + (over ? 0.5 : 0))},
           {f(s), f(s + 1), DeckBox, 1}, {paintAt(s, StructurePaint), 0.9f, 0, 0}});
    }
  }
}

// The toy rolls on its side like a wheel, and its cap is the right end of the axle. A cap that went
// under the ball would have to go through the road.
void FrameBuilder::rollToy(Frame& frame) {
  const double x = header_[scene::BallX], d = header_[scene::Distance];
  const double way = d - toyDistance_;
  const bool goes = way > 1e-4 && way < 5;
  const double wanted = goes ? std::clamp((x - toyX_) / way * 1.3, -0.45, 0.45) : 0;
  axle_ += (wanted - axle_) * std::min(1.0, header_[scene::DeltaTime] * 7);
  toyX_ = x;
  toyDistance_ = d;
  turnToy(d / kBallRadius, axle_, frame);
}

void FrameBuilder::turnToy(double rolled, double axle, Frame& frame) {
  const double a = std::remainder(rolled, 2 * kPi);
  const double c = std::cos(a), s = std::sin(a), e = std::cos(axle), g = std::sin(axle);
  frame.roll[0] = {f(e), f(g * s), f(g * c), 0};
  frame.roll[1] = {0, f(c), f(-s), 0};
  frame.roll[2] = {f(-g), f(e * s), f(e * c), 0};
}

// A cap with a ring, as on a toy for a tree. It turns together with the ball.
void FrameBuilder::buildCap(const Vec4& ball, Frame& frame) const {
  const auto add = [&](double x, double y, double z, double wide, double tall) {
    const Vec4 *r = frame.roll.data();
    // The rows of the roll are the axes of the view, with z along the road.
    const double u = r[0].x * x + r[0].y * y + r[0].z * z;
    const double up = r[1].x * x + r[1].y * y + r[1].z * z;
    const double ahead = r[2].x * x + r[2].y * y + r[2].z * z;
    frame.orbs.push_back(
        {{ball.x, ball.y, ball.z, 0}, {f(wide), f(tall), CapOrb, ball.w}, {f(u), f(up), f(ahead), 0}});
  };
  add(kBallRadius + 0.03, 0, 0, 0.19, 0.09);
  constexpr int kBeads = 10;
  for (int i = 0; i < kBeads; i++) {
    const double a = i * 2 * kPi / kBeads;
    add(kBallRadius + 0.22 + std::sin(a) * 0.12, std::cos(a) * 0.12, 0, 0.042, 0.042);
  }
}

void FrameBuilder::buildOrbs(const Look& look, Frame& frame) {
  const double d = header_[scene::Distance];
  const double height = header_[scene::BallHeight];
  const bool falling = header_[scene::Falling] != 0;
  frame.ball = {};
  for (size_t i = 0; i < 3; i++) {
    const double* row = header_ + scene::Roll + i * 3;
    frame.roll[i] = {f(row[0]), f(row[1]), f(row[2]), 0};
  }
  if (!firstPerson_ && (header_[scene::Crashed] == 0 || falling)) {
    const auto r = static_cast<float>(kBallRadius);
    const double dim = falling ? std::clamp(1 + height * 0.1, 0.1, 1.0) : 1;
    const Vec4 where{f(header_[scene::BallX]), f(height + kBallRadius), f(d), 0};
    frame.ball = {where.x, where.y, where.z, falling ? 0 : r};
    const bool toy = frame.pattern == kToyPattern;
    if (toy) rollToy(frame);
    frame.orbs.push_back({where, {r, r, BallOrb, f(dim)}, {1, 1, 1, toy ? 2.0f : 1.0f}});
    if (toy) buildCap({where.x, where.y, where.z, f(dim)}, frame);
  }
  for (const Spark& spark : sparks_) {
    if (spark.z < cameraS_ || spark.z > cameraS_ + kFar) continue;
    const double bob = calm_ ? 0 : 0.12 * std::sin(time_ * 4);
    frame.orbs.push_back(
        {{f(spark.x), f(0.95 + bob), f(spark.z), 0}, {0.42f, 0.66f, SparkOrb, 1}, look.particle});
  }
  moveParticles();
  for (const Particle& p : particles_) {
    if (p.s < cameraS_ + 0.8) continue;
    const bool dust = p.gravity == 0;
    const Vec4& tone = p.tint > 0 ? look.danger : p.tint < 0 ? look.ball : look.particle;
    const double light = std::min(1.0, p.life * 1.6) * (dust ? 0.4 : 1);
    frame.orbs.push_back(
        {{f(p.x), f(p.y), f(p.s), 1},
         {dust ? 0.02f : 0.07f, dust ? 0.3f : 0.07f, SplinterOrb, f(light)}, tone});
  }
}

} // namespace voidroll::gpu
