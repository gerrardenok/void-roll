#import <Metal/Metal.h>
#import <QuartzCore/CAMetalLayer.h>

#include "../cpp/gpu/Display.h"
#include "../cpp/third_party/sokol/sokol_gfx.h"

namespace voidroll::gpu {

namespace {

class MetalDisplay : public Display {
 public:
  explicit MetalDisplay(id<MTLDevice> device) : device_(device) {}

  bool attach(void* window) override {
    layer_ = (__bridge CAMetalLayer *)window;
    drawable_ = nil;
    return true;
  }

  void describe(sg_environment& environment) override {
    environment.defaults.color_format = SG_PIXELFORMAT_BGRA8;
    environment.defaults.depth_format = SG_PIXELFORMAT_NONE;
    environment.defaults.sample_count = 1;
    environment.metal.device = (__bridge const void *)device_;
  }

  bool begin(sg_swapchain& screen) override {
    // Without a pool of its own the thread would never free the drawables.
    @autoreleasepool {
      drawable_ = [layer_ nextDrawable];
    }
    if (drawable_ == nil) return false;
    screen.width = static_cast<int>(drawable_.texture.width);
    screen.height = static_cast<int>(drawable_.texture.height);
    screen.sample_count = 1;
    screen.color_format = SG_PIXELFORMAT_BGRA8;
    screen.depth_format = SG_PIXELFORMAT_NONE;
    screen.metal.current_drawable = (__bridge const void *)drawable_;
    return true;
  }

  // The library has already asked Metal to show the picture.
  bool end() override {
    drawable_ = nil;
    return true;
  }

 private:
  id<MTLDevice> device_;
  CAMetalLayer *layer_ = nil;
  id<CAMetalDrawable> drawable_ = nil;
};

} // namespace

std::unique_ptr<Display> makeDisplay() {
  id<MTLDevice> device = MTLCreateSystemDefaultDevice();
  return device == nil ? nullptr : std::make_unique<MetalDisplay>(device);
}

void logLine(const char *text) {
  NSLog(@"VoidRoll: %s", text);
}

} // namespace voidroll::gpu
