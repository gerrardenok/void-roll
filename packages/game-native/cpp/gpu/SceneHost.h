#pragma once

#include <condition_variable>
#include <memory>
#include <mutex>
#include <optional>
#include <thread>
#include <vector>

#include "Display.h"
#include "FrameBuilder.h"
#include "SceneRenderer.h"

namespace voidroll::gpu {

/**
 * Draws on its own thread, so the game and the menus never wait for the video chip.
 * The game leaves a scene, the thread takes the last one. All methods may be called from anywhere.
 */
class SceneHost {
 public:
  static SceneHost& instance();

  // The window of the view. Returns when the thread has really let the old one go.
  void setWindow(void* window);
  void setGlyphs(Glyphs glyphs);
  void setLook(const Look& look);
  void reset();
  void emit(Burst burst, int count);
  void draw(const double* scene, size_t length);

 private:
  SceneHost() = default;
  void run();
  void drawFrame();
  void dropDevice();
  void measure(double spent);

  std::mutex mutex_;
  std::condition_variable wake_, done_;
  bool started_ = false;

  // Shared, under the mutex.
  void* window_ = nullptr;
  bool windowChanged_ = false;
  std::optional<Glyphs> newGlyphs_;
  std::optional<Look> newLook_;
  std::vector<double> scene_;
  bool sceneWaits_ = false, resetWaits_ = false;
  std::vector<std::pair<Burst, int>> bursts_;

  // Only of the thread.
  std::unique_ptr<Display> display_;
  std::unique_ptr<SceneRenderer> renderer_;
  bool attached_ = false, broken_ = false;
  FrameBuilder builder_;
  Glyphs glyphs_;
  bool glyphsChanged_ = false;
  Look look_;
  Frame frame_;
  std::vector<double> current_;
  int width_ = 0, height_ = 0;
  double lastFrame_ = 0, sum_ = 0, longest_ = 0, work_ = 0;
  int frames_ = 0, late_ = 0;
};

} // namespace voidroll::gpu
