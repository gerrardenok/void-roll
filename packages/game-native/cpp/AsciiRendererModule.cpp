#include "AsciiRendererModule.h"

#include <utility>

#include "BallPattern.h"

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
        return jsi::Value::undefined();
      }};
  // emitBurst(burst, count)
  methodMap_["emitBurst"] = MethodMetadata{
      2, [](jsi::Runtime& rt, TurboModule& module, const jsi::Value* args, size_t count) {
        if (count < 2) throw jsi::JSError(rt, "emitBurst needs 2 arguments");
        rendererOf(module).emit(
            static_cast<voidroll::Burst>(static_cast<int>(args[0].asNumber())),
            static_cast<int>(args[1].asNumber()));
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
