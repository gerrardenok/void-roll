#include "AsciiRenderer.h"

#include <algorithm>
#include <cmath>

#include "Glyphs.h"
#include "SceneLayout.h"

namespace voidroll {

namespace {

constexpr size_t kMaxParticles = 600;

} // namespace

// Adds the new ones and lets all of them fly for one frame.
void AsciiRenderer::moveParticles() {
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
  }
  particles_.erase(
      std::remove_if(
          particles_.begin(), particles_.end(), [](const Particle& p) { return p.life <= 0; }),
      particles_.end());
}

void AsciiRenderer::drawParticles() {
  moveParticles();
  for (const Particle& p : particles_) {
    const double z = p.s - cameraS_;
    if (z < 0.8) continue;
    const double px = ((p.x - cameraX_) / z + bend_) * focal_;
    const double c = std::floor((centerX_ + px) / cellWidth_);
    const double r =
        std::floor((horizon_ + cameraRoll_ * px - (p.y - cameraY_) * focal_ / z) / cellHeight_);
    if (c < 0 || c >= columns_ || r < 0 || r >= rows_) continue;
    const size_t index = cellAt(static_cast<int>(c), static_cast<int>(r));
    paint(Part::Particle);
    // Dust takes the color of what is behind it.
    if (p.glyph == gBar && p.gravity == 0) material_ = grid_[index * 4 + 3];
    put(index,
        std::min(1.0, p.life * 1.6), p.tint, p.glyph);
  }
}

} // namespace voidroll
