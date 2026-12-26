#pragma once

#include <memory>

struct sg_environment;
struct sg_swapchain;

namespace voidroll::gpu {

/**
 * The connection to the video chip and the window of the app. Every system has its own:
 * Metal on iOS, OpenGL ES on Android. Used only on the thread that draws.
 */
class Display {
 public:
  virtual ~Display() = default;
  // Null takes the window away, the chip keeps everything that was loaded.
  virtual bool attach(void* window) = 0;
  virtual void describe(sg_environment& environment) = 0;
  // False when there is nothing to draw on now.
  virtual bool begin(sg_swapchain& screen) = 0;
  // False when the connection is lost and must be made again.
  virtual bool end() = 0;
};

// Written for every system. Null when it has no suitable video chip.
std::unique_ptr<Display> makeDisplay();
void logLine(const char* text);

} // namespace voidroll::gpu
