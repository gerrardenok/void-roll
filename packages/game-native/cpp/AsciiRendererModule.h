#pragma once

#include <memory>

#include <ReactCommon/CallInvoker.h>
#include <ReactCommon/TurboModule.h>

#include "AsciiRenderer.h"

namespace facebook::react {

/**
 * Lets JavaScript call the renderer directly. Scenes and frames are passed as
 * ArrayBuffers, so nothing is copied or converted between the two worlds.
 */
class AsciiRendererModule : public TurboModule {
 public:
  static constexpr auto kModuleName = "VoidRollAsciiRenderer";

  explicit AsciiRendererModule(std::shared_ptr<CallInvoker> jsInvoker);

  voidroll::AsciiRenderer& renderer() {
    return renderer_;
  }

 private:
  voidroll::AsciiRenderer renderer_;
};

} // namespace facebook::react
