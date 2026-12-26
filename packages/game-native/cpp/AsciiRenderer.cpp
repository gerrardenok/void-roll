#include "AsciiRenderer.h"

#include <algorithm>
#include <cmath>
#include <cstring>

#include "MathUtils.h"
#include "SceneLayout.h"

namespace voidroll {

void AsciiRenderer::resize(
    int columns, int rows, double cellWidth, double cellHeight, const uint8_t* brightnessGlyphs) {
  cellColumns_ = std::max(1, columns);
  cellRows_ = std::max(1, rows);
  fullCellWidth_ = cellWidth;
  fullCellHeight_ = cellHeight;
  useCells(nullptr);
  std::copy_n(brightnessGlyphs, brightnessGlyphs_.size(), brightnessGlyphs_.begin());
  const auto count = static_cast<size_t>(columns_ * kDetail);
  top_.assign(count, rows_);
  lastHeight_.assign(count, 0);
  slabY_.assign(count * kSlabs, 0);
  slabHeight_.assign(count * kSlabs, 0);
  slabSlice_.assign(count * kSlabs, 0);
}

void AsciiRenderer::useCells(uint8_t* grid) {
  detailed_ = false;
  grid_ = grid;
  columns_ = cellColumns_;
  rows_ = cellRows_;
  cellWidth_ = fullCellWidth_;
  cellHeight_ = fullCellHeight_;
}

void AsciiRenderer::useDetail(uint8_t* detail) {
  detailed_ = true;
  grid_ = detail;
  columns_ = cellColumns_ * kDetail;
  rows_ = cellRows_ * kDetail;
  cellWidth_ = fullCellWidth_ / kDetail;
  cellHeight_ = fullCellHeight_ / kDetail;
}

void AsciiRenderer::reset() {
  particles_.clear();
  pending_.clear();
  cameraRoll_ = 0;
  rush_ = 0;
  yaw_ = 0;
  menuLift_ = 0;
  freeShare_ = 1;
  fresh_ = true;
}

void AsciiRenderer::emit(Burst burst, int count) {
  if (pending_.size() < 32) pending_.emplace_back(burst, std::clamp(count, 0, 200));
}

bool AsciiRenderer::render(
    const double* scene, size_t sceneLength, uint8_t* grid, size_t gridLength,
    uint8_t* detail, size_t detailLength) {
  const size_t cells = static_cast<size_t>(columns_) * static_cast<size_t>(rows_);
  if (columns_ == 0 || gridLength != cells * 4) return false;
  if (detail != nullptr && detailLength != gridLength * kDetail * kDetail) return false;
  if (!parse(scene, sceneLength)) return false;
  std::memset(grid, 0, gridLength);
  if (detail != nullptr) std::memset(detail, 0, detailLength);
  useCells(grid);
  time_ = header_[scene::Time];
  calm_ = header_[scene::ReducedMotion] != 0;
  if (header_[scene::Loading] != 0) {
    const SkyView sky = drawLoading();
    if (detail != nullptr) {
      useDetail(detail);
      drawSkyDetail(sky);
    }
  } else {
    updateCamera();
    // The world finds out where the road turns, and the sky turns with it.
    const auto sky = [&] {
      return SkyView{centerX_, horizon_, cameraRoll_, yaw_ + turn_ * 0.4};
    };
    if (detail != nullptr) {
      useDetail(detail);
      drawWorld();
      drawSkyDetail(sky());
      useCells(grid);
    }
    drawWorld();
    drawSky(sky());
    const bool ballVisible = header_[scene::Crashed] == 0 || header_[scene::Falling] != 0;
    if (!firstPerson_ && ballVisible) {
      const double side = ((header_[scene::BallX] - cameraX_) / back_ + bend_) * focal_;
      const double height = header_[scene::BallHeight];
      const double roadY = at(heights_, header_[scene::Distance]);
      const double y = horizon_ + cameraRoll_ * side -
          focal_ * (roadY + height + kBallRadius - cameraY_) / back_;
      const double dim =
          header_[scene::Falling] != 0 ? std::clamp(1 + height * 0.1, 0.1, 1.0) : 1.0;
      const double radius = kBallRadius * focal_ / back_;
      if (detail != nullptr) {
        useDetail(detail);
        shadeAroundBall(centerX_ + side, y, radius);
        useCells(grid);
      }
      drawBall(centerX_ + side, y, radius, dim);
    }
    drawParticles();
  }
  useCells(nullptr);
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
  // One NaN would stay in the camera, which remembers the previous frame.
  if (!std::all_of(data, data + needed, [](double v) { return std::isfinite(v); })) return false;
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

// Hills and jumps move the ball on the screen. Above a menu there is little room for that,
// so the whole view moves instead and the ball stays between the top and the menu.
double AsciiRenderer::menuShift(double ballY, double room) const {
  const double y = horizon_ - focal_ * (ballY - cameraY_) / back_;
  const double margin = kBallRadius * focal_ / back_ + 1.5 * cellHeight_;
  if (room < margin * 2) return room / 2 - y;
  return std::clamp(y, margin, room - margin) - y;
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
  freeShare_ += (free - freeShare_) * (free < 1 ? std::min(1.0, dt * 7) : 1);
  zoom_ += ((header_[scene::CloseUp] != 0 ? 1.3 : 1) - zoom_) * std::min(1.0, dt * 6);
  const double rush =
      running && !calm_ ? std::clamp((header_[scene::Speed] - 11) / 16, 0.0, 1.0) : 0;
  rush_ += (rush - rush_) * std::min(1.0, dt * 3);
  focal_ *= 1 - 0.08 * rush_;
  fast_ = smoothstep(9, 20, header_[scene::Speed]);

  const double jump = header_[scene::BallHeight];
  const double down = std::max(0.0, -slope);
  cameraY_ = roadY +
      (firstPerson_ ? 1.35 + down * 2 + std::max(jump, -3.0)
                    : 3.1 + down * 10 + std::max(0.0, jump) * 0.38);
  horizon_ = height * ((firstPerson_ ? 0.47 : 0.41) - menuLift_) +
      focal_ * slope * (slope < 0 ? 0.4 : 0.75);
  if (free < 1 && !firstPerson_ && header_[scene::Falling] == 0) {
    horizon_ += menuShift(roadY + jump + kBallRadius, freeShare_ * height);
  }
  cameraX_ = header_[scene::BallX] * (firstPerson_ ? 1 : 0.72);
  centerX_ = width / 2;
  planetElevation_ = (portrait ? 0.25 : 0.2) * height / focal_;
  planetRadius_ = std::min(0.34, planetElevation_ * 0.62);
  if (!fresh_) yaw_ += (d - lastDistance_) * at(curvatures_, d) * 0.4;
  lastDistance_ = d;
  fresh_ = false;

  // Dust rushes past at speed.
  const bool rolling = running && header_[scene::Crashed] == 0;
  if (rolling && rush_ > 0.12 && random() < rush_ * dt * 35) emit(Burst::Dust, 1);
}

} // namespace voidroll
