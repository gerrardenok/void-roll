// Draws scenes with the video chip of a Mac. Used by the preview of the 3D scene.
// Input: width, height, cell width, cell height, atlas width, atlas height (numbers), the atlas,
// 256 shades, the look (floats), then scenes, each after its length.
// Output: the last picture, BGRA. The errors have the time of a frame.
// With SOAK=<frames> it draws the scenes again and again and fails when something piles up.
#import <Metal/Metal.h>
#import <QuartzCore/CAMetalLayer.h>
#include <mach/mach.h>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

#define SOKOL_GFX_IMPL
#include "../cpp/third_party/sokol/sokol_gfx.h"

#include "../cpp/gpu/FrameBuilder.h"
#include "../cpp/gpu/SceneRenderer.h"

using namespace voidroll::gpu;

namespace {
template <typename T>
bool read(T* to, size_t count) {
  return std::fread(to, sizeof(T), count, stdin) == count;
}

double megabytes() {
  task_vm_info_data_t info;
  mach_msg_type_number_t count = TASK_VM_INFO_COUNT;
  task_info(mach_task_self(), TASK_VM_INFO, reinterpret_cast<task_info_t>(&info), &count);
  return static_cast<double>(info.phys_footprint) / 1048576;
}

// Waits until the video chip has done everything it was given.
void finish() {
  id<MTLCommandBuffer> last = [(__bridge id<MTLCommandQueue>)sg_mtl_command_queue() commandBuffer];
  [last commit];
  [last waitUntilCompleted];
}

// Changes everything that changes in a long game: scenes, the size of the screen, the font, the
// ball. Returns false when something piles up or a frame takes too long.
bool soak(SceneRenderer& renderer, FrameBuilder& builder, const std::vector<std::vector<double>>& scenes,
          Glyphs& glyphs, const Look& look, CAMetalLayer* layer, int frames) {
  constexpr double kMaxGrowth = 8, kMaxFrame = 8;
  Frame frame;
  const CGSize size = layer.drawableSize;
  const int part = frames / 10;
  double before = 0, total = 0, after = 0;
  int objects = 0, peak = 0;
  std::vector<double> times;
  for (int i = 0; i < frames; i++) {
    @autoreleasepool {
      if (i % 100 == 0) {
        const double share = i % 200 == 0 ? 1 : 0.8;
        layer.drawableSize = CGSizeMake(std::round(size.width * share), std::round(size.height * share));
        builder.resize(layer.drawableSize.width, layer.drawableSize.height);
        renderer.setGlyphs(glyphs);
      }
      if (i % 97 == 0) builder.emit(voidroll::Burst::Debris, 170);
      const auto& scene = scenes[static_cast<size_t>(i) % scenes.size()];
      builder.build(scene.data(), scene.size(), look, frame);
      frame.pattern = i / 60 % 10;
      id<CAMetalDrawable> drawable = [layer nextDrawable];
      sg_swapchain screen{};
      screen.width = static_cast<int>(drawable.texture.width);
      screen.height = static_cast<int>(drawable.texture.height);
      screen.sample_count = 1;
      screen.color_format = SG_PIXELFORMAT_BGRA8;
      screen.depth_format = SG_PIXELFORMAT_NONE;
      screen.metal.current_drawable = (__bridge const void*)drawable;
      finish();
      const auto start = std::chrono::steady_clock::now();
      renderer.draw(frame, look, screen);
      finish();
      times.push_back(
          std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count());
      total += times.back();
    }
    // The first tenth fills the caches of the system.
    if (i == part) {
      before = megabytes();
      objects = SceneRenderer::objects();
    }
    if (i > part) peak = std::max(peak, SceneRenderer::objects());
  }
  after = megabytes();
  std::sort(times.begin(), times.end());
  const double slow = times[times.size() * 99 / 100];
  std::fprintf(
      stderr, "%d frames: memory %.1f -> %.1f MB, objects %d -> %d, frame %.2f ms, slowest 1%% from %.2f ms",
      frames, before, after, objects, peak, total / frames, slow);
  return after - before < kMaxGrowth && peak <= objects && total / frames < kMaxFrame;
}
} // namespace

int main() {
  @autoreleasepool {
    double head[6];
    if (!read(head, 6)) return 2;
    const int width = static_cast<int>(head[0]), height = static_cast<int>(head[1]);
    Glyphs glyphs;
    glyphs.cellWidth = static_cast<float>(head[2]);
    glyphs.cellHeight = static_cast<float>(head[3]);
    glyphs.width = static_cast<int>(head[4]);
    glyphs.height = static_cast<int>(head[5]);
    glyphs.pixels.resize(static_cast<size_t>(glyphs.width) * static_cast<size_t>(glyphs.height));
    glyphs.shades.resize(256);
    Look look;
    if (!read(glyphs.pixels.data(), glyphs.pixels.size()) || !read(glyphs.shades.data(), 256) ||
        !read(&look, 1)) {
      return 2;
    }
    id<MTLDevice> device = MTLCreateSystemDefaultDevice();
    CAMetalLayer* layer = [CAMetalLayer layer];
    layer.device = device;
    layer.pixelFormat = MTLPixelFormatBGRA8Unorm;
    layer.framebufferOnly = NO;
    // Not limited by the screen of the computer.
    layer.displaySyncEnabled = NO;
    layer.drawableSize = CGSizeMake(width, height);
    sg_environment environment{};
    environment.defaults.color_format = SG_PIXELFORMAT_BGRA8;
    environment.defaults.depth_format = SG_PIXELFORMAT_NONE;
    environment.defaults.sample_count = 1;
    environment.metal.device = (__bridge const void*)device;
    SceneRenderer renderer(environment);
    if (!renderer.ready()) return 4;
    renderer.setGlyphs(glyphs);
    FrameBuilder builder;
    builder.resize(width, height);
    Frame frame;
    std::vector<double> scene;
    double length, building = 0;
    int frames = 0;
    const char* soaking = std::getenv("SOAK");
    std::vector<std::vector<double>> scenes;
    id<CAMetalDrawable> last = nil;
    while (read(&length, 1)) {
      scene.resize(static_cast<size_t>(length));
      if (!read(scene.data(), scene.size())) return 2;
      if (soaking != nullptr) {
        scenes.push_back(scene);
        continue;
      }
      const auto start = std::chrono::steady_clock::now();
      if (!builder.build(scene.data(), scene.size(), look, frame)) return 3;
      building += std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
      frames++;
    }
    if (soaking != nullptr) {
      return soak(renderer, builder, scenes, glyphs, look, layer, std::atoi(soaking)) ? 0 : 5;
    }
    last = [layer nextDrawable];
    sg_swapchain screen{};
    screen.width = width;
    screen.height = height;
    screen.sample_count = 1;
    screen.color_format = SG_PIXELFORMAT_BGRA8;
    screen.depth_format = SG_PIXELFORMAT_NONE;
    screen.metal.current_drawable = (__bridge const void*)last;
    renderer.draw(frame, look, screen);
    const size_t row = static_cast<size_t>(width) * 4;
    id<MTLBuffer> pixels = [device newBufferWithLength:row * static_cast<size_t>(height)
                                               options:MTLResourceStorageModeShared];
    id<MTLCommandQueue> queue = (__bridge id<MTLCommandQueue>)sg_mtl_command_queue();
    id<MTLCommandBuffer> commands = [queue commandBuffer];
    id<MTLBlitCommandEncoder> blit = [commands blitCommandEncoder];
    [blit copyFromTexture:last.texture
                     sourceSlice:0
                     sourceLevel:0
                    sourceOrigin:MTLOriginMake(0, 0, 0)
                      sourceSize:MTLSizeMake(static_cast<NSUInteger>(width), static_cast<NSUInteger>(height), 1)
                        toBuffer:pixels
               destinationOffset:0
          destinationBytesPerRow:row
        destinationBytesPerImage:row * static_cast<size_t>(height)];
    [blit endEncoding];
    [commands commit];
    [commands waitUntilCompleted];
    std::fwrite([pixels contents], 1, row * static_cast<size_t>(height), stdout);
    std::fprintf(stderr, "%.3f ms to build a frame, %zu boxes\n", building / frames, frame.boxes.size());
  }
  return 0;
}
