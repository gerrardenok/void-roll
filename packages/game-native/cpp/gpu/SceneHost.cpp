#include "SceneHost.h"

#include <chrono>
#include <cstdio>
#include <utility>

#include "../third_party/sokol/sokol_gfx.h"

namespace voidroll::gpu {

namespace {

double nowMs() {
  using namespace std::chrono;
  return duration<double, std::milli>(steady_clock::now().time_since_epoch()).count();
}

} // namespace

// Lives as long as the process: the thread must not outlive it.
SceneHost& SceneHost::instance() {
  static SceneHost* host = new SceneHost();
  return *host;
}

void SceneHost::setWindow(void* window) {
  std::unique_lock lock(mutex_);
  if (!started_) {
    if (window == nullptr) return;
    started_ = true;
    std::thread([this] { run(); }).detach();
  }
  window_ = window;
  windowChanged_ = true;
  wake_.notify_one();
  done_.wait(lock, [this] { return !windowChanged_; });
}

void SceneHost::setGlyphs(Glyphs glyphs) {
  const std::lock_guard lock(mutex_);
  newGlyphs_ = std::move(glyphs);
}

void SceneHost::setLook(const Look& look) {
  const std::lock_guard lock(mutex_);
  newLook_ = look;
}

void SceneHost::reset() {
  const std::lock_guard lock(mutex_);
  resetWaits_ = true;
  bursts_.clear();
}

void SceneHost::emit(Burst burst, int count) {
  const std::lock_guard lock(mutex_);
  if (bursts_.size() < 32) bursts_.emplace_back(burst, count);
}

void SceneHost::draw(const double* scene, size_t length) {
  if (length < scene::HeaderSize) return;
  const std::lock_guard lock(mutex_);
  // Time does not stop in a scene that nobody has drawn.
  const double missed = sceneWaits_ ? scene_[scene::DeltaTime] : 0;
  scene_.assign(scene, scene + length);
  scene_[scene::DeltaTime] += missed;
  sceneWaits_ = true;
  wake_.notify_one();
}

void SceneHost::run() {
  while (true) {
    {
      std::unique_lock lock(mutex_);
      wake_.wait(lock, [this] { return windowChanged_ || sceneWaits_; });
      if (windowChanged_) {
        if (window_ != nullptr && !display_ && !broken_) {
          display_ = makeDisplay();
          if (!display_) {
            broken_ = true;
            logLine("No suitable video chip");
          }
        }
        attached_ = display_ && display_->attach(window_) && window_ != nullptr;
        width_ = height_ = 0;
        lastFrame_ = 0;
        windowChanged_ = false;
        done_.notify_all();
        continue;
      }
      sceneWaits_ = false;
      current_.swap(scene_);
      if (newGlyphs_) {
        glyphs_ = std::move(*newGlyphs_);
        newGlyphs_.reset();
        glyphsChanged_ = true;
      }
      if (newLook_) {
        look_ = *newLook_;
        newLook_.reset();
      }
      if (std::exchange(resetWaits_, false)) builder_.reset();
      for (const auto& [burst, count] : bursts_) builder_.emit(burst, count);
      bursts_.clear();
    }
    if (attached_) drawFrame();
  }
}

void SceneHost::dropDevice() {
  renderer_.reset();
  display_.reset();
  attached_ = false;
}

void SceneHost::drawFrame() {
  if (!renderer_) {
    sg_environment environment{};
    display_->describe(environment);
    renderer_ = std::make_unique<SceneRenderer>(environment);
    if (!renderer_->ready()) {
      logLine("The shaders were refused");
      broken_ = true;
      dropDevice();
      return;
    }
    glyphsChanged_ = true;
  }
  if (glyphs_.width == 0) return;
  if (glyphsChanged_) renderer_->setGlyphs(glyphs_);
  glyphsChanged_ = false;
  sg_swapchain screen{};
  if (!display_->begin(screen)) return;
  const double start = nowMs();
  if (screen.width != width_ || screen.height != height_) {
    width_ = screen.width;
    height_ = screen.height;
    builder_.resize(width_, height_);
  }
  if (!builder_.build(current_.data(), current_.size(), look_, frame_)) return;
  renderer_->draw(frame_, look_, screen);
  const double spent = nowMs() - start;
  if (!display_->end()) {
    // The system took the chip away. Everything is loaded again for the next scene.
    logLine("The video chip was lost");
    dropDevice();
    display_ = makeDisplay();
    const std::lock_guard lock(mutex_);
    // A window that is leaving now is handled by its own message.
    attached_ = display_ && !windowChanged_ && display_->attach(window_) && window_ != nullptr;
    return;
  }
  measure(spent);
}

// Every ten seconds a line for the log: how even the picture is.
void SceneHost::measure(double spent) {
  const double now = nowMs();
  const double passed = now - lastFrame_;
  lastFrame_ = now;
  // The first frame, or a pause.
  if (passed > 500) return;
  sum_ += passed;
  work_ += spent;
  longest_ = std::max(longest_, passed);
  if (passed > 25) late_++;
  if (++frames_ < 600) return;
  std::array<char, 160> line{};
  std::snprintf(
      line.data(), line.size(), "frames %.1f/s, longest %.1f ms, late %d of %d, processor %.2f ms",
      1000 * frames_ / sum_, longest_, late_, frames_, work_ / frames_);
  logLine(line.data());
  sum_ = work_ = longest_ = 0;
  frames_ = late_ = 0;
}

} // namespace voidroll::gpu
