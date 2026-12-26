#include "AsciiRendererModule.h"

#include <cstring>
#include <utility>

#include "BallPattern.h"
#include "gpu/SceneHost.h"

namespace facebook::react {

namespace {

jsi::ArrayBuffer bufferArgument(jsi::Runtime& rt, const jsi::Value& value) {
  return value.asObject(rt).getArrayBuffer(rt);
}

voidroll::AsciiRenderer& rendererOf(TurboModule& module) {
  return static_cast<AsciiRendererModule&>(module).renderer();
}

} // namespace

AsciiRendererModule::AsciiRendererModule(std::shared_ptr<CallInvoker> jsInvoker)
    : TurboModule(kModuleName, std::move(jsInvoker)) {
  // resize(columns, rows, cellWidth, cellHeight, brightnessGlyphs)
  methodMap_["resize"] = MethodMetadata{
      5, [](jsi::Runtime& rt, TurboModule& module, const jsi::Value* args, size_t count) {
        if (count < 5) throw jsi::JSError(rt, "resize needs 5 arguments");
        auto glyphs = bufferArgument(rt, args[4]);
        if (glyphs.size(rt) != 256) throw jsi::JSError(rt, "256 brightness glyphs are needed");
        rendererOf(module).resize(
            static_cast<int>(args[0].asNumber()),
            static_cast<int>(args[1].asNumber()),
            args[2].asNumber(),
            args[3].asNumber(),
            glyphs.data(rt));
        return jsi::Value::undefined();
      }};
  methodMap_["reset"] = MethodMetadata{
      0, [](jsi::Runtime&, TurboModule& module, const jsi::Value*, size_t) {
        rendererOf(module).reset();
        voidroll::gpu::SceneHost::instance().reset();
        return jsi::Value::undefined();
      }};
  // emitBurst(burst, count)
  methodMap_["emitBurst"] = MethodMetadata{
      2, [](jsi::Runtime& rt, TurboModule& module, const jsi::Value* args, size_t count) {
        if (count < 2) throw jsi::JSError(rt, "emitBurst needs 2 arguments");
        const auto burst = static_cast<voidroll::Burst>(static_cast<int>(args[0].asNumber()));
        const int size = static_cast<int>(args[1].asNumber());
        rendererOf(module).emit(burst, size);
        voidroll::gpu::SceneHost::instance().emit(burst, size);
        return jsi::Value::undefined();
      }};
  // render(scene, sceneLength, grid, detail): boolean
  methodMap_["render"] = MethodMetadata{
      4, [](jsi::Runtime& rt, TurboModule& module, const jsi::Value* args, size_t count) {
        if (count < 4) throw jsi::JSError(rt, "render needs 4 arguments");
        auto scene = bufferArgument(rt, args[0]);
        auto grid = bufferArgument(rt, args[2]);
        auto detail = bufferArgument(rt, args[3]);
        const double length = args[1].asNumber();
        // Compared before the cast, so a huge or wrong number cannot overflow.
        if (!(length >= 0 && length <= static_cast<double>(scene.size(rt) / sizeof(double)))) {
          throw jsi::JSError(rt, "The scene is longer than its buffer");
        }
        return jsi::Value(rendererOf(module).render(
            reinterpret_cast<const double*>(scene.data(rt)),
            static_cast<size_t>(length),
            grid.data(rt),
            grid.size(rt),
            detail.data(rt),
            detail.size(rt)));
      }};
  // setGlyphs(width, height, cellWidth, cellHeight, pixels, brightnessGlyphs)
  methodMap_["setGlyphs"] = MethodMetadata{
      6, [](jsi::Runtime& rt, TurboModule&, const jsi::Value* args, size_t count) {
        if (count < 6) throw jsi::JSError(rt, "setGlyphs needs 6 arguments");
        voidroll::gpu::Glyphs glyphs;
        glyphs.width = static_cast<int>(args[0].asNumber());
        glyphs.height = static_cast<int>(args[1].asNumber());
        glyphs.cellWidth = static_cast<float>(args[2].asNumber());
        glyphs.cellHeight = static_cast<float>(args[3].asNumber());
        auto pixels = bufferArgument(rt, args[4]);
        auto shades = bufferArgument(rt, args[5]);
        const bool fits = glyphs.width > 0 && glyphs.height > 0 &&
            pixels.size(rt) == static_cast<size_t>(glyphs.width) * static_cast<size_t>(glyphs.height);
        if (!fits || shades.size(rt) != 256) throw jsi::JSError(rt, "The atlas has a wrong size");
        glyphs.pixels.assign(pixels.data(rt), pixels.data(rt) + pixels.size(rt));
        glyphs.shades.assign(shades.data(rt), shades.data(rt) + 256);
        voidroll::gpu::SceneHost::instance().setGlyphs(std::move(glyphs));
        return jsi::Value::undefined();
      }};
  // setLook(colors)
  methodMap_["setLook"] = MethodMetadata{
      1, [](jsi::Runtime& rt, TurboModule&, const jsi::Value* args, size_t count) {
        if (count < 1) throw jsi::JSError(rt, "setLook needs 1 argument");
        auto colors = bufferArgument(rt, args[0]);
        voidroll::gpu::Look look;
        if (colors.size(rt) != sizeof(look)) throw jsi::JSError(rt, "The look has a wrong size");
        std::memcpy(&look, colors.data(rt), sizeof(look));
        voidroll::gpu::SceneHost::instance().setLook(look);
        return jsi::Value::undefined();
      }};
  // canDrawScene(): boolean
  methodMap_["canDrawScene"] = MethodMetadata{
      0, [](jsi::Runtime&, TurboModule&, const jsi::Value*, size_t) {
        return jsi::Value(voidroll::gpu::makeDisplay() != nullptr);
      }};
  // drawScene(scene, sceneLength)
  methodMap_["drawScene"] = MethodMetadata{
      2, [](jsi::Runtime& rt, TurboModule&, const jsi::Value* args, size_t count) {
        if (count < 2) throw jsi::JSError(rt, "drawScene needs 2 arguments");
        auto scene = bufferArgument(rt, args[0]);
        const double length = args[1].asNumber();
        if (!(length >= 0 && length <= static_cast<double>(scene.size(rt) / sizeof(double)))) {
          throw jsi::JSError(rt, "The scene is longer than its buffer");
        }
        voidroll::gpu::SceneHost::instance().draw(
            reinterpret_cast<const double*>(scene.data(rt)), static_cast<size_t>(length));
        return jsi::Value::undefined();
      }};
  // drawBallPreview(pattern, darkSecondColor, cells)
  methodMap_["drawBallPreview"] = MethodMetadata{
      3, [](jsi::Runtime& rt, TurboModule&, const jsi::Value* args, size_t count) {
        if (count < 3) throw jsi::JSError(rt, "drawBallPreview needs 3 arguments");
        auto cells = bufferArgument(rt, args[2]);
        if (cells.size(rt) != voidroll::kPreviewColumns * voidroll::kPreviewRows * 3) {
          throw jsi::JSError(rt, "The preview buffer has a wrong size");
        }
        voidroll::drawBallPreview(
            static_cast<int>(args[0].asNumber()), args[1].asBool(), cells.data(rt));
        return jsi::Value::undefined();
      }};
}

} // namespace facebook::react
