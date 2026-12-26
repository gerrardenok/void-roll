#include <EGL/egl.h>
#include <GLES3/gl3.h>
#include <android/log.h>
#include <android/native_window_jni.h>
#include <jni.h>

#include <array>

#include "../../../../cpp/gpu/SceneHost.h"
#include "../../../../cpp/third_party/sokol/sokol_gfx.h"

namespace voidroll::gpu {

namespace {

class EglDisplay : public Display {
 public:
  ~EglDisplay() override {
    if (display_ == EGL_NO_DISPLAY) return;
    eglMakeCurrent(display_, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    dropSurface();
    if (idle_ != EGL_NO_SURFACE) eglDestroySurface(display_, idle_);
    if (context_ != EGL_NO_CONTEXT) eglDestroyContext(display_, context_);
    // The display is shared with the rest of the app, so it is not closed.
  }

  bool open() {
    display_ = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    if (display_ == EGL_NO_DISPLAY || !eglInitialize(display_, nullptr, nullptr)) return false;
    constexpr EGLint kEs3 = 0x40;
    const std::array<EGLint, 15> wanted{
        EGL_RENDERABLE_TYPE, kEs3, EGL_SURFACE_TYPE, EGL_WINDOW_BIT | EGL_PBUFFER_BIT,
        EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8,
        EGL_DEPTH_SIZE, 0, EGL_NONE};
    EGLint count = 0;
    if (!eglChooseConfig(display_, wanted.data(), &config_, 1, &count) || count == 0) return false;
    const std::array<EGLint, 3> version{EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    context_ = eglCreateContext(display_, config_, EGL_NO_CONTEXT, version.data());
    const std::array<EGLint, 5> tiny{EGL_WIDTH, 1, EGL_HEIGHT, 1, EGL_NONE};
    idle_ = eglCreatePbufferSurface(display_, config_, tiny.data());
    return context_ != EGL_NO_CONTEXT && idle_ != EGL_NO_SURFACE && rest();
  }

  bool attach(void* window) override {
    // Without a window the context stays alive on a surface of one pixel.
    const bool resting = rest();
    dropSurface();
    if (window == nullptr) return resting;
    surface_ = eglCreateWindowSurface(
        display_, config_, static_cast<ANativeWindow*>(window), nullptr);
    if (surface_ == EGL_NO_SURFACE) return false;
    if (!eglMakeCurrent(display_, surface_, surface_, context_)) return false;
    eglSwapInterval(display_, 1);
    return true;
  }

  void describe(sg_environment& environment) override {
    environment.defaults.color_format = SG_PIXELFORMAT_RGBA8;
    environment.defaults.depth_format = SG_PIXELFORMAT_NONE;
    environment.defaults.sample_count = 1;
  }

  bool begin(sg_swapchain& screen) override {
    EGLint width = 0, height = 0;
    eglQuerySurface(display_, surface_, EGL_WIDTH, &width);
    eglQuerySurface(display_, surface_, EGL_HEIGHT, &height);
    if (width < 1 || height < 1) return false;
    screen.width = width;
    screen.height = height;
    screen.sample_count = 1;
    screen.color_format = SG_PIXELFORMAT_RGBA8;
    screen.depth_format = SG_PIXELFORMAT_NONE;
    return true;
  }

  bool end() override {
    if (eglSwapBuffers(display_, surface_)) return true;
    // A window that is just being closed is not a loss.
    return eglGetError() != EGL_CONTEXT_LOST;
  }

 private:
  bool rest() { return eglMakeCurrent(display_, idle_, idle_, context_) == EGL_TRUE; }
  void dropSurface() {
    if (surface_ != EGL_NO_SURFACE) eglDestroySurface(display_, surface_);
    surface_ = EGL_NO_SURFACE;
  }

  EGLDisplay display_ = EGL_NO_DISPLAY;
  EGLConfig config_ = nullptr;
  EGLContext context_ = EGL_NO_CONTEXT;
  EGLSurface surface_ = EGL_NO_SURFACE, idle_ = EGL_NO_SURFACE;
};

} // namespace

std::unique_ptr<Display> makeDisplay() {
  auto display = std::make_unique<EglDisplay>();
  if (!display->open()) return nullptr;
  return display;
}

void logLine(const char* text) {
  __android_log_write(ANDROID_LOG_INFO, "VoidRoll", text);
}

namespace {

ANativeWindow* current = nullptr;

// Called on the main thread. Android takes the surface away when this returns.
void setSurface(JNIEnv* env, jclass, jobject surface) {
  ANativeWindow* next = surface == nullptr ? nullptr : ANativeWindow_fromSurface(env, surface);
  SceneHost::instance().setWindow(next);
  if (current != nullptr) ANativeWindow_release(current);
  current = next;
}

} // namespace
} // namespace voidroll::gpu

// Named, not registered: the class is loaded long after the library.
extern "C" JNIEXPORT void JNICALL Java_com_voidroll_gamenative_SceneSurface_setSurface(
    JNIEnv* env, jclass type, jobject surface) {
  voidroll::gpu::setSurface(env, type, surface);
}
