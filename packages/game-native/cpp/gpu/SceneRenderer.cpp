#include "SceneRenderer.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstring>

#include "../BallPattern.h"
#include "../Glyphs.h"
#include "../MathUtils.h"
#include "../third_party/sokol/sokol_gfx.h"
#include "scene.glsl.h"

#ifdef __ANDROID__
#include <android/log.h>
#endif

namespace voidroll::gpu {

namespace {

constexpr size_t kMaxBoxes = 1024, kMaxOrbs = 800, kMaxProps = 512, kFlakes = 260;
constexpr int kSamples = 4;
constexpr int kPatternSize = 64;
// Pixels across the picture of the scene. The characters hide the rest.
constexpr int kMinPicture = 400, kMaxPicture = 640;
// Width of a character that lies on the world, metres.
constexpr float kLetter = 0.09f;

void report(
    const char* tag, uint32_t level, uint32_t item, const char* message, uint32_t line,
    const char*, void*) {
  if (level > 2) return;
#ifdef __ANDROID__
  __android_log_print(
      ANDROID_LOG_ERROR, "VoidRoll", "%s %u:%u %s", tag, item, line, message ? message : "");
#else
  std::fprintf(stderr, "%s %u:%u %s\n", tag, item, line, message ? message : "");
#endif
}

template <typename T>
sg_buffer fixedBuffer(const std::vector<T>& items, bool index = false) {
  sg_buffer_desc desc{};
  desc.usage.vertex_buffer = !index;
  desc.usage.index_buffer = index;
  desc.data = {items.data(), items.size() * sizeof(T)};
  return sg_make_buffer(&desc);
}

sg_buffer changingBuffer(size_t size) {
  sg_buffer_desc desc{};
  desc.size = size;
  desc.usage.vertex_buffer = true;
  desc.usage.write_transient = true;
  return sg_make_buffer(&desc);
}

template <typename T>
void write(sg_buffer buffer, const std::vector<T>& items, size_t count) {
  sg_write_buffer_desc desc{};
  desc.src.data = {items.data(), count * sizeof(T)};
  desc.dst.buffer = buffer;
  sg_write_buffer_transient(&desc);
}

struct Mesh {
  sg_buffer vertices{}, indices{};
  int count = 0;
};

Mesh groundMesh() {
  std::vector<float> v;
  std::vector<uint16_t> n;
  // From a little behind the first metre: at the start the camera stands there.
  constexpr int kBehind = 10, kRows = 150;
  const auto strip = [&](const std::vector<float>& across, float land) {
    const auto base = static_cast<uint16_t>(v.size() / 3);
    const auto columns = static_cast<uint16_t>(across.size());
    for (int row = 0; row <= kRows; row++) {
      for (const float u : across) v.insert(v.end(), {u, static_cast<float>(row - kBehind), land});
    }
    for (uint16_t row = 0; row < kRows; row++) {
      for (uint16_t c = 0; c + 1 < columns; c++) {
        const auto a = static_cast<uint16_t>(base + row * columns + c);
        const auto b = static_cast<uint16_t>(a + 1), d = static_cast<uint16_t>(a + columns);
        const auto e = static_cast<uint16_t>(d + 1);
        n.insert(n.end(), {a, b, d, b, e, d});
      }
    }
  };
  strip({-4, 0, 4}, 0);
  std::vector<float> right, left;
  // Small near the road, larger far away from it.
  float step = 0.9f;
  for (float u = 4.42f; u < 150; u += step, step *= 1.06f) right.push_back(u);
  for (auto u = right.rbegin(); u != right.rend(); ++u) left.push_back(-*u);
  strip(left, 1);
  strip(right, 1);
  return {fixedBuffer(v), fixedBuffer(n, true), static_cast<int>(n.size())};
}

Mesh boxMesh() {
  std::vector<float> v;
  std::vector<uint16_t> n;
  for (int axis = 0; axis < 3; axis++) {
    for (int side = 0; side < 2; side++) {
      const auto base = static_cast<uint16_t>(v.size() / 6);
      for (int k = 0; k < 4; k++) {
        std::array<float, 6> point{};
        point[static_cast<size_t>(axis)] = static_cast<float>(side);
        point[static_cast<size_t>((axis + 1) % 3)] = static_cast<float>(k & 1);
        point[static_cast<size_t>((axis + 2) % 3)] = static_cast<float>(k >> 1);
        point[static_cast<size_t>(3 + axis)] = side ? 1.0f : -1.0f;
        v.insert(v.end(), point.begin(), point.end());
      }
      for (const int k : {0, 1, 2, 1, 3, 2}) n.push_back(static_cast<uint16_t>(base + k));
    }
  }
  return {fixedBuffer(v), fixedBuffer(n, true), static_cast<int>(n.size())};
}

Mesh orbMesh() {
  std::vector<float> v;
  std::vector<uint16_t> n;
  constexpr int kAround = 32, kDown = 16;
  for (int j = 0; j <= kDown; j++) {
    for (int i = 0; i <= kAround; i++) {
      const float a = static_cast<float>(i) / kAround * 6.2831853f;
      const float b = static_cast<float>(j) / kDown * 3.1415927f;
      v.insert(v.end(), {std::sin(b) * std::cos(a), std::cos(b), std::sin(b) * std::sin(a)});
    }
  }
  for (int j = 0; j < kDown; j++) {
    for (int i = 0; i < kAround; i++) {
      const auto a = static_cast<uint16_t>(j * (kAround + 1) + i);
      const auto b = static_cast<uint16_t>(a + kAround + 1);
      const auto c = static_cast<uint16_t>(a + 1), d = static_cast<uint16_t>(b + 1);
      n.insert(n.end(), {a, b, c, c, b, d});
    }
  }
  return {fixedBuffer(v), fixedBuffer(n, true), static_cast<int>(n.size())};
}

// Rings of a lathe, the shader gives them their size.
Mesh propMesh() {
  std::vector<float> v;
  std::vector<uint16_t> n;
  constexpr int kAround = 20, kRings = 11;
  for (int ring = 0; ring < kRings; ring++) {
    for (int i = 0; i <= kAround; i++) {
      v.insert(v.end(), {static_cast<float>(i) / kAround, static_cast<float>(ring)});
    }
  }
  for (int ring = 0; ring + 1 < kRings; ring++) {
    for (int i = 0; i < kAround; i++) {
      const auto a = static_cast<uint16_t>(ring * (kAround + 1) + i);
      const auto b = static_cast<uint16_t>(a + kAround + 1);
      const auto c = static_cast<uint16_t>(a + 1), d = static_cast<uint16_t>(b + 1);
      n.insert(n.end(), {a, b, c, c, b, d});
    }
  }
  return {fixedBuffer(v), fixedBuffer(n, true), static_cast<int>(n.size())};
}

// Squares at random places, the same every time.
Mesh flakeMesh() {
  std::vector<float> v;
  std::vector<uint16_t> n;
  for (size_t i = 0; i < kFlakes; i++) {
    const auto k = static_cast<double>(i);
    const auto base = static_cast<uint16_t>(v.size() / 6);
    for (int c = 0; c < 4; c++) {
      v.insert(v.end(), {c & 1 ? 1.0f : -1.0f, c & 2 ? 1.0f : -1.0f});
      for (int j = 0; j < 4; j++) v.push_back(static_cast<float>(hashPair(k, 11.0 + j)));
    }
    for (const int c : {0, 1, 2, 1, 3, 2}) n.push_back(static_cast<uint16_t>(base + c));
  }
  return {fixedBuffer(v), fixedBuffer(n, true), static_cast<int>(n.size())};
}

// The pattern of the ball on the six sides of a cube, from the same function as the characters.
std::vector<uint8_t> patternPixels(int pattern, bool dark) {
  std::vector<uint8_t> pixels(static_cast<size_t>(kPatternSize) * kPatternSize * 6 * 4);
  size_t p = 0;
  for (int side = 0; side < 6; side++) {
    for (int j = 0; j < kPatternSize; j++) {
      for (int i = 0; i < kPatternSize; i++, p += 4) {
        const double a = (i + 0.5) / kPatternSize * 2 - 1, b = (j + 0.5) / kPatternSize * 2 - 1;
        const std::array<std::array<double, 3>, 6> directions{
            {{1, -b, -a}, {-1, -b, a}, {a, 1, b}, {a, -1, -b}, {a, -b, 1}, {-a, -b, -1}}};
        const auto& d = directions[static_cast<size_t>(side)];
        const double length = std::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
        const PatternSample s =
            sampleBallPattern(pattern, d[0] / length, d[1] / length, d[2] / length, dark);
        pixels[p] = static_cast<uint8_t>(std::clamp(s.brightness, 0.0, 1.0) * 255);
        pixels[p + 1] = static_cast<uint8_t>(std::clamp(s.tint, 0.0, 1.0) * 255);
        pixels[p + 3] = 255;
      }
    }
  }
  return pixels;
}

sg_range rangeOf(const auto& block) {
  return {&block, sizeof(block)};
}

} // namespace

struct SceneRenderer::Resources {
  Mesh ground, box, orb, prop, flake;
  sg_buffer boxes{}, orbs{}, props{}, full{};
  sg_pipeline groundPipe{}, boxPipe{}, orbPipe{}, propPipe{}, skyPipe{}, asciiPipe{}, flakePipe{};
  sg_pipeline groundInk{}, boxInk{}, orbInk{}, propInk{};
  sg_sampler smooth{}, sharp{};
  sg_pixel_format screenFormat = SG_PIXELFORMAT_NONE;

  // Depends on the size of the screen.
  int width = 0, height = 0;
  sg_image color{}, depth{}, picture{};
  sg_view colorView{}, depthView{}, pictureTarget{}, pictureView{};
  int inkWidth = 0, inkHeight = 0;
  sg_image ink{}, inkDepth{};
  sg_view inkTarget{}, inkDepthView{}, inkView{};

  sg_image glyphs{}, shades{}, pattern{};
  sg_view glyphsView{}, shadesView{}, patternView{};
  float cellWidth = 8, cellHeight = 11;
  float atlasHeight = 1;
  int patternNumber = -1;
  bool patternDark = false;

  static sg_view textureView(sg_image image) {
    sg_view_desc desc{};
    desc.texture.image = image;
    return sg_make_view(&desc);
  }
  static void drop(sg_image& image, sg_view& view) {
    sg_destroy_view(view);
    sg_destroy_image(image);
    image = {};
    view = {};
  }

  void makePipelines(sg_pixel_format screen) {
    screenFormat = screen;
    const auto scene = [](const sg_shader_desc* shader) {
      sg_pipeline_desc desc{};
      desc.shader = sg_make_shader(shader);
      desc.index_type = SG_INDEXTYPE_UINT16;
      desc.colors[0].pixel_format = SG_PIXELFORMAT_RGBA8;
      desc.depth.pixel_format = SG_PIXELFORMAT_DEPTH;
      desc.depth.compare = SG_COMPAREFUNC_LESS_EQUAL;
      desc.depth.write_enabled = true;
      desc.sample_count = kSamples;
      return desc;
    };
    const sg_backend backend = sg_query_backend();
    sg_pipeline_desc desc = scene(ground_shader_desc(backend));
    desc.layout.attrs[ATTR_ground_place].format = SG_VERTEXFORMAT_FLOAT3;
    groundPipe = sg_make_pipeline(&desc);
    // The same things once more, as characters in the full size of the screen.
    const auto inked = [&desc](const sg_shader_desc* shader) {
      sg_pipeline_desc again = desc;
      again.shader = sg_make_shader(shader);
      again.colors[0].pixel_format = SG_PIXELFORMAT_RG8;
      again.sample_count = 1;
      return sg_make_pipeline(&again);
    };
    groundInk = inked(ground_ink_shader_desc(backend));

    desc = scene(box_shader_desc(backend));
    desc.layout.buffers[1].step_func = SG_VERTEXSTEP_PER_INSTANCE;
    desc.layout.attrs[ATTR_box_corner].format = SG_VERTEXFORMAT_FLOAT3;
    desc.layout.attrs[ATTR_box_face].format = SG_VERTEXFORMAT_FLOAT3;
    for (const int slot : {ATTR_box_across, ATTR_box_along, ATTR_box_paint}) {
      desc.layout.attrs[slot].format = SG_VERTEXFORMAT_FLOAT4;
      desc.layout.attrs[slot].buffer_index = 1;
    }
    boxPipe = sg_make_pipeline(&desc);
    boxInk = inked(box_ink_shader_desc(backend));

    desc = scene(orb_shader_desc(backend));
    desc.layout.buffers[1].step_func = SG_VERTEXSTEP_PER_INSTANCE;
    desc.layout.attrs[ATTR_orb_point].format = SG_VERTEXFORMAT_FLOAT3;
    for (const int slot : {ATTR_orb_where, ATTR_orb_shape, ATTR_orb_tone}) {
      desc.layout.attrs[slot].format = SG_VERTEXFORMAT_FLOAT4;
      desc.layout.attrs[slot].buffer_index = 1;
    }
    orbPipe = sg_make_pipeline(&desc);
    orbInk = inked(orb_ink_shader_desc(backend));

    desc = scene(prop_shader_desc(backend));
    desc.layout.buffers[1].step_func = SG_VERTEXSTEP_PER_INSTANCE;
    desc.layout.attrs[ATTR_prop_turn].format = SG_VERTEXFORMAT_FLOAT2;
    for (const int slot : {ATTR_prop_where, ATTR_prop_shape, ATTR_prop_tone, ATTR_prop_extra}) {
      desc.layout.attrs[slot].format = SG_VERTEXFORMAT_FLOAT4;
      desc.layout.attrs[slot].buffer_index = 1;
    }
    propPipe = sg_make_pipeline(&desc);
    propInk = inked(prop_ink_shader_desc(backend));

    desc = scene(sky_shader_desc(backend));
    desc.index_type = SG_INDEXTYPE_NONE;
    desc.depth.compare = SG_COMPAREFUNC_ALWAYS;
    desc.depth.write_enabled = false;
    desc.layout.attrs[ATTR_sky_corner].format = SG_VERTEXFORMAT_FLOAT2;
    skyPipe = sg_make_pipeline(&desc);

    desc = {};
    desc.shader = sg_make_shader(ascii_shader_desc(backend));
    desc.layout.attrs[ATTR_ascii_corner].format = SG_VERTEXFORMAT_FLOAT2;
    desc.colors[0].pixel_format = screen;
    desc.depth.pixel_format = SG_PIXELFORMAT_NONE;
    desc.sample_count = 1;
    asciiPipe = sg_make_pipeline(&desc);

    desc.shader = sg_make_shader(flake_shader_desc(backend));
    desc.layout = {};
    desc.layout.attrs[ATTR_flake_corner].format = SG_VERTEXFORMAT_FLOAT2;
    desc.layout.attrs[ATTR_flake_seed].format = SG_VERTEXFORMAT_FLOAT4;
    desc.index_type = SG_INDEXTYPE_UINT16;
    desc.colors[0].blend.enabled = true;
    desc.colors[0].blend.src_factor_rgb = SG_BLENDFACTOR_SRC_ALPHA;
    desc.colors[0].blend.dst_factor_rgb = SG_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
    desc.colors[0].blend.src_factor_alpha = SG_BLENDFACTOR_ZERO;
    desc.colors[0].blend.dst_factor_alpha = SG_BLENDFACTOR_ONE;
    flakePipe = sg_make_pipeline(&desc);
  }

  void dropTargets() {
    for (const sg_view view : {colorView, depthView, pictureTarget, pictureView}) sg_destroy_view(view);
    for (const sg_image image : {color, depth, picture}) sg_destroy_image(image);
  }

  void resizeInk(int w, int h) {
    if (w == inkWidth && h == inkHeight) return;
    for (const sg_view view : {inkTarget, inkDepthView, inkView}) sg_destroy_view(view);
    for (const sg_image image : {ink, inkDepth}) sg_destroy_image(image);
    inkWidth = w;
    inkHeight = h;
    sg_image_desc desc{};
    desc.width = w;
    desc.height = h;
    desc.pixel_format = SG_PIXELFORMAT_RG8;
    desc.sample_count = 1;
    desc.usage.color_attachment = true;
    ink = sg_make_image(&desc);
    desc.usage = {};
    desc.usage.depth_stencil_attachment = true;
    desc.pixel_format = SG_PIXELFORMAT_DEPTH;
    inkDepth = sg_make_image(&desc);
    sg_view_desc view{};
    view.color_attachment.image = ink;
    inkTarget = sg_make_view(&view);
    view = {};
    view.depth_stencil_attachment.image = inkDepth;
    inkDepthView = sg_make_view(&view);
    inkView = textureView(ink);
  }

  void resize(int screenWidth, int screenHeight) {
    resizeInk(screenWidth, screenHeight);
    const int w = std::clamp(screenWidth / 2, std::min(kMinPicture, screenWidth), kMaxPicture);
    const int h = std::max(1, static_cast<int>(static_cast<int64_t>(w) * screenHeight / screenWidth));
    if (w == width && h == height) return;
    dropTargets();
    width = w;
    height = h;
    sg_image_desc desc{};
    desc.width = w;
    desc.height = h;
    desc.pixel_format = SG_PIXELFORMAT_RGBA8;
    desc.sample_count = kSamples;
    desc.usage.color_attachment = true;
    color = sg_make_image(&desc);
    desc.usage = {};
    desc.usage.depth_stencil_attachment = true;
    desc.pixel_format = SG_PIXELFORMAT_DEPTH;
    depth = sg_make_image(&desc);
    desc.usage = {};
    desc.usage.resolve_attachment = true;
    desc.pixel_format = SG_PIXELFORMAT_RGBA8;
    desc.sample_count = 1;
    picture = sg_make_image(&desc);
    sg_view_desc view{};
    view.color_attachment.image = color;
    colorView = sg_make_view(&view);
    view = {};
    view.depth_stencil_attachment.image = depth;
    depthView = sg_make_view(&view);
    view = {};
    view.resolve_attachment.image = picture;
    pictureTarget = sg_make_view(&view);
    pictureView = textureView(picture);
  }

  void setPattern(int number, bool dark) {
    if (number == patternNumber && dark == patternDark) return;
    patternNumber = number;
    patternDark = dark;
    drop(pattern, patternView);
    const std::vector<uint8_t> pixels = patternPixels(number, dark);
    sg_image_desc desc{};
    desc.type = SG_IMAGETYPE_CUBE;
    desc.width = desc.height = kPatternSize;
    desc.num_slices = 6;
    desc.pixel_format = SG_PIXELFORMAT_RGBA8;
    desc.data = {pixels.data(), pixels.size()};
    pattern = sg_make_image(&desc);
    patternView = textureView(pattern);
  }

  static sg_image bytesImage(int w, int h, const std::vector<uint8_t>& bytes) {
    sg_image_desc desc{};
    desc.width = w;
    desc.height = h;
    desc.pixel_format = SG_PIXELFORMAT_R8;
    desc.data = {bytes.data(), bytes.size()};
    return sg_make_image(&desc);
  }
};

SceneRenderer::SceneRenderer(const sg_environment& environment)
    : r_(std::make_unique<Resources>()) {
  sg_desc desc{};
  desc.environment = environment;
  desc.logger.func = report;
  desc.uniform_buffer_size = 256 * 1024;
  sg_setup(&desc);
  r_->ground = groundMesh();
  r_->box = boxMesh();
  r_->orb = orbMesh();
  r_->prop = propMesh();
  r_->flake = flakeMesh();
  r_->boxes = changingBuffer(kMaxBoxes * sizeof(Box));
  r_->orbs = changingBuffer(kMaxOrbs * sizeof(Orb));
  r_->props = changingBuffer(kMaxProps * sizeof(Prop));
  // One triangle over the whole screen.
  r_->full = fixedBuffer(std::vector<float>{-1, -1, 3, -1, -1, 3});
  sg_sampler_desc sampler{};
  sampler.min_filter = sampler.mag_filter = SG_FILTER_LINEAR;
  sampler.wrap_u = sampler.wrap_v = sampler.wrap_w = SG_WRAP_CLAMP_TO_EDGE;
  r_->smooth = sg_make_sampler(&sampler);
  sampler.min_filter = sampler.mag_filter = SG_FILTER_NEAREST;
  r_->sharp = sg_make_sampler(&sampler);
  r_->makePipelines(environment.defaults.color_format);
}

SceneRenderer::~SceneRenderer() {
  sg_shutdown();
}

bool SceneRenderer::ready() const {
  for (const sg_pipeline pipe :
       {r_->groundPipe, r_->boxPipe, r_->orbPipe, r_->skyPipe, r_->asciiPipe, r_->groundInk,
        r_->boxInk, r_->orbInk, r_->propPipe, r_->propInk, r_->flakePipe}) {
    if (sg_query_pipeline_state(pipe) != SG_RESOURCESTATE_VALID) return false;
  }
  return true;
}

int SceneRenderer::objects() {
  const sg_total_stats total = sg_query_stats().total;
  uint32_t alive = 0;
  for (const auto& kind : {total.buffers, total.images, total.samplers, total.views, total.shaders,
                           total.pipelines}) {
    alive += kind.alive;
  }
  return static_cast<int>(alive);
}

void SceneRenderer::setGlyphs(const Glyphs& glyphs) {
  Resources::drop(r_->glyphs, r_->glyphsView);
  Resources::drop(r_->shades, r_->shadesView);
  r_->glyphs = Resources::bytesImage(glyphs.width, glyphs.height, glyphs.pixels);
  r_->shades = Resources::bytesImage(256, 1, glyphs.shades);
  r_->glyphsView = Resources::textureView(r_->glyphs);
  r_->shadesView = Resources::textureView(r_->shades);
  r_->cellWidth = glyphs.cellWidth;
  r_->cellHeight = glyphs.cellHeight;
  r_->atlasHeight = static_cast<float>(glyphs.height);
}

void SceneRenderer::draw(const Frame& frame, const Look& look, const sg_swapchain& screen) {
  Resources& r = *r_;
  if (r.glyphs.id == 0 || screen.width < 1 || screen.height < 1) return;
  r.resize(screen.width, screen.height);
  r.setPattern(frame.pattern, frame.darkSecond);
  const size_t boxes = std::min(frame.boxes.size(), kMaxBoxes);
  const size_t orbs = std::min(frame.orbs.size(), kMaxOrbs);
  if (boxes > 0) write(r.boxes, frame.boxes, boxes);
  if (orbs > 0) write(r.orbs, frame.orbs, orbs);
  const size_t props = std::min(frame.props.size(), kMaxProps);
  if (props > 0) write(r.props, frame.props, props);

  world_params_t world{};
  world.lens = frame.lens;
  world.tilt = frame.tilt;
  world.eye = frame.eye;
  world.clock = frame.clock;
  std::copy(frame.track.begin(), frame.track.end(), world.track);
  std::copy(look.colors.begin(), look.colors.end(), world.colors);
  light_params_t light{};
  light.ball = frame.ball;
  light.arches = frame.arches;
  light.danger = look.danger;
  light.arrows = frame.arrows;
  light.decor = frame.decor;
  std::copy(frame.blockers.begin(), frame.blockers.end(), light.blockers);
  std::copy(frame.blockerInfo.begin(), frame.blockerInfo.end(), light.blocker_info);
  const sg_range worldRange = rangeOf(world), lightRange = rangeOf(light);

  sg_pass pass{};
  pass.action.colors[0].load_action = SG_LOADACTION_DONTCARE;
  // Only the finished picture is kept, a phone never writes the samples to its memory.
  pass.action.colors[0].store_action = SG_STOREACTION_DONTCARE;
  pass.action.depth.load_action = SG_LOADACTION_CLEAR;
  pass.action.depth.clear_value = 1;
  pass.action.depth.store_action = SG_STOREACTION_DONTCARE;
  pass.attachments.colors[0] = r.colorView;
  pass.attachments.resolves[0] = r.pictureTarget;
  pass.attachments.depth_stencil = r.depthView;
  sg_begin_pass(&pass);

  sky_params_t sky{};
  sky.view = frame.skyView;
  sky.planets = frame.planets;
  sky.lean = frame.tilt;
  sky.stars = frame.stars;
  sky.sky_ink = look.skyInk;
  sky.sky_fill = look.skyFill;
  sg_bindings bindings{};
  bindings.vertex_buffers[0] = r.full;
  sg_apply_pipeline(r.skyPipe);
  sg_apply_bindings(&bindings);
  const sg_range skyRange = rangeOf(sky);
  sg_apply_uniforms(UB_sky_params, &skyRange);
  sg_draw(0, 3, 1);

  ink_params_t letters{};
  const auto across = static_cast<float>(screen.width);
  letters.grain = {
      kLetter * frame.lens.x * across / 2, r.cellWidth / 2, kLetter, r.cellHeight / r.cellWidth};
  letters.pace = {frame.rowGap, 0, 1, r.atlasHeight / r.cellHeight};
  letters.sheet = {static_cast<float>(kGlyphCount), 3, 3, r.cellWidth};
  const sg_range lettersRange = rangeOf(letters);

  const auto drawMesh = [&](sg_pipeline pipe, const Mesh& mesh, sg_buffer instances, size_t count,
                            bool ink = false) {
    if (count == 0) return;
    bindings = {};
    bindings.vertex_buffers[0] = mesh.vertices;
    bindings.vertex_buffers[1] = instances;
    bindings.index_buffer = mesh.indices;
    const bool orb = pipe.id == r.orbPipe.id;
    if (orb) {
      bindings.views[VIEW_pattern_tex] = r.patternView;
      bindings.samplers[SMP_pattern_smp] = r.smooth;
    }
    if (ink) {
      bindings.views[VIEW_glyphs_tex] = r.glyphsView;
      bindings.views[VIEW_shades_tex] = r.shadesView;
      bindings.samplers[SMP_smooth_smp] = r.smooth;
      bindings.samplers[SMP_sharp_smp] = r.sharp;
    }
    sg_apply_pipeline(pipe);
    sg_apply_bindings(&bindings);
    sg_apply_uniforms(UB_world_params, &worldRange);
    if (ink) sg_apply_uniforms(UB_ink_params, &lettersRange);
    if (!ink || pipe.id == r.groundInk.id) sg_apply_uniforms(UB_light_params, &lightRange);
    if (orb) {
      ball_params_t ball{};
      ball.roll0 = frame.roll[0];
      ball.roll1 = frame.roll[1];
      ball.roll2 = frame.roll[2];
      ball.ball_color = look.ball;
      ball.second_color = look.second;
      const sg_range range = rangeOf(ball);
      sg_apply_uniforms(UB_ball_params, &range);
    }
    sg_draw(0, mesh.count, static_cast<int>(count));
  };
  drawMesh(r.boxPipe, r.box, r.boxes, boxes);
  drawMesh(r.orbPipe, r.orb, r.orbs, orbs);
  drawMesh(r.propPipe, r.prop, r.props, props);
  if (frame.world) drawMesh(r.groundPipe, r.ground, {}, 1);
  sg_end_pass();

  pass = {};
  pass.action.colors[0].load_action = SG_LOADACTION_CLEAR;
  pass.action.depth.load_action = SG_LOADACTION_CLEAR;
  pass.action.depth.clear_value = 1;
  pass.action.depth.store_action = SG_STOREACTION_DONTCARE;
  pass.attachments.colors[0] = r.inkTarget;
  pass.attachments.depth_stencil = r.inkDepthView;
  sg_begin_pass(&pass);
  if (frame.world) {
    drawMesh(r.boxInk, r.box, r.boxes, boxes, true);
    drawMesh(r.orbInk, r.orb, r.orbs, orbs, true);
    drawMesh(r.propInk, r.prop, r.props, props, true);
    drawMesh(r.groundInk, r.ground, {}, 1, true);
  }
  sg_end_pass();

  pass = {};
  pass.action.colors[0].load_action = SG_LOADACTION_DONTCARE;
  pass.swapchain = screen;
  sg_begin_pass(&pass);
  ascii_params_t ascii{};
  ascii.screen = {
      static_cast<float>(screen.width), static_cast<float>(screen.height), r.cellWidth, r.cellHeight};
  ascii.atlas = {static_cast<float>(kGlyphCount), 3, r.atlasHeight / r.cellHeight, 0};
  ascii.state = {frame.calm, sg_query_features().origin_top_left ? 1.0f : 0.0f, 0, 0};
  bindings = {};
  bindings.vertex_buffers[0] = r.full;
  bindings.views[VIEW_scene_tex] = r.pictureView;
  bindings.views[VIEW_ink_tex] = r.inkView;
  bindings.views[VIEW_glyphs_tex] = r.glyphsView;
  bindings.views[VIEW_shades_tex] = r.shadesView;
  bindings.samplers[SMP_smooth_smp] = r.smooth;
  bindings.samplers[SMP_sharp_smp] = r.sharp;
  sg_apply_pipeline(r.asciiPipe);
  sg_apply_bindings(&bindings);
  const sg_range asciiRange = rangeOf(ascii);
  sg_apply_uniforms(UB_ascii_params, &asciiRange);
  sg_draw(0, 3, 1);
  if (frame.snowfall) {
    bindings = {};
    bindings.vertex_buffers[0] = r.flake.vertices;
    bindings.index_buffer = r.flake.indices;
    bindings.views[VIEW_glyphs_tex] = r.glyphsView;
    bindings.samplers[SMP_smooth_smp] = r.smooth;
    sg_apply_pipeline(r.flakePipe);
    sg_apply_bindings(&bindings);
    sg_apply_uniforms(UB_world_params, &worldRange);
    sg_apply_uniforms(UB_ink_params, &lettersRange);
    sg_draw(0, r.flake.count, 1);
  }
  sg_end_pass();
  sg_commit();
}

} // namespace voidroll::gpu
