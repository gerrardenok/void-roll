// Shaders of the 3D scene. After a change: npm run shaders
//
// The world is built in coordinates of the road: u across it, y up, s along it, in metres.
// The vertex shaders bend it along the track, so the meshes themselves never change.
@ctype vec4 voidroll::gpu::Vec4

@block world
// Metres of the track the shader knows, and pairs of colors: 8 locations by 4 parts, ink and fill.
#define TRACK 152
#define COLORS 64
layout(binding = 0) uniform world_params {
  // 2 * focal / width, 2 * focal / height, 1 - 2 * horizon / height, unused
  vec4 lens;
  // Lean of the view: cos, sin, and the point it turns around for a distance of 1
  vec4 tilt;
  // x, y, s, the first metre of the track
  vec4 eye;
  // time, metres of the track, animated water, unused
  vec4 clock;
  // height, height of hills only, center, location + share of it
  vec4 track[TRACK];
  vec4 colors[COLORS];
};

vec4 track_at(float s) {
  float local = clamp(s - eye.w, 0.0, clock.y - 1.001);
  int i = int(local);
  return mix(track[i], track[i + 1], local - float(i));
}
// Location and how far it has come.
vec2 biome_at(float s) {
  int i = int(clamp(floor(s) - eye.w, 0.0, clock.y - 1.0));
  float value = track[i].w;
  return vec2(floor(value), fract(value) / 0.99);
}
// Bends the road: from u, y, s to a place in the world. The part around `middle` is moved and
// turned as one piece, so an arch stays an arch and stands across the road in a bend.
vec3 bend(vec3 p, float middle) {
  float slope = (track_at(middle + 1.0).z - track_at(middle - 1.0).z) * 0.5;
  vec2 ahead = vec2(slope, 1.0) / sqrt(1.0 + slope * slope);
  // Far from the road the land only moves, or it would fold.
  float side = clamp(p.x, -12.0, 12.0);
  float along = p.z - middle;
  return vec3(
    track_at(middle).z + side * ahead.y + (p.x - side) + along * ahead.x,
    p.y,
    middle + along * ahead.y - side * ahead.x);
}
vec4 project(vec3 p) {
  vec3 v = p - eye.xyz;
  // The view turns around the ball as a whole, so nothing in it changes its form.
  vec2 q = v.xy - tilt.zw * v.z;
  v.xy = vec2(tilt.x * q.x + tilt.y * q.y, tilt.x * q.y - tilt.y * q.x) + tilt.zw * v.z;
  const float near = 0.3;
  const float far = 400.0;
  return vec4(
    v.x * lens.x,
    v.z * lens.z + v.y * lens.y,
    (v.z * (far + near) - 2.0 * far * near) / (far - near),
    v.z);
}
@end

@block noise
float hash2(vec2 p) {
  uvec2 q = uvec2(ivec2(p));
  uint n = q.x * 374761393u + q.y * 668265263u;
  n = (n ^ (n >> 13u)) * 1274126177u;
  return float((n ^ (n >> 16u)) >> 8u) / 16777216.0;
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
    f.y);
}
@end

@block light
#define BLOCKERS 8
layout(binding = 1) uniform light_params {
  // The ball: u, y over the road, s, radius (0 when it is not there)
  vec4 ball;
  // Arches stand from, to; the speed from 0 to 1, time
  vec4 arches;
  vec4 danger;
  // left, right, from, to
  vec4 blockers[BLOCKERS];
  // height, unused; for pits: 1
  vec4 blocker_info[BLOCKERS];
  // Arrows before a full obstacle: from, to
  vec4 arrows;
};
const vec3 SUN = vec3(-0.458, 0.692, -0.559);

float width_of(float x) { return max(fwidth(x), 1e-4); }

// Share of a window covered by stripes, so that a pattern melts and never flickers.
float covered(float to, float period, float width) {
  float whole = floor(to / period);
  return whole * width + min(to - whole * period, width);
}
float stripes(float x, float period, float width, float window) {
  return (covered(x + (width + window) * 0.5, period, width)
    - covered(x + (width - window) * 0.5, period, width)) / window;
}
float band(float x, float from, float to, float window) {
  float overlap = min(x + window * 0.5, to) - max(x - window * 0.5, from);
  return clamp(overlap / window, 0.0, 1.0);
}

// How much of the sun reaches a point over the road. Every shadow is found by a ray.
float sunlight(vec3 p, float distance) {
  float light = 1.0;
  float window = max(fwidth(p.z), 0.25);
  if (p.z > arches.x && p.z < arches.y + 12.0) {
    // The beam of the nearest arch, then its left leg.
    float t = max((5.95 - p.y) / SUN.y, 0.0);
    float u = p.x + SUN.x * t;
    float beam = stripes(p.z + SUN.z * t, 11.0, 1.1, window)
      * band(abs(u), -1.0, 5.4, 0.4) * step(p.y, 5.4);
    float side = (-5.0 - p.x) / SUN.x;
    float leg = side > 0.35 ? stripes(p.z + SUN.z * side, 11.0, 0.8, window)
      * band(p.y + SUN.y * side, -20.0, 6.4, 0.3) : 0.0;
    light *= 1.0 - max(beam, leg);
  }
  for (int i = 0; i < BLOCKERS; i++) {
    float height = blocker_info[i].x;
    if (height <= 0.05 || p.y > height - 0.05) continue;
    // The part of the ray that is lower than the top.
    float reach = (height - p.y) / SUN.y;
    vec4 b = blockers[i];
    vec2 u = (b.xy - p.x) / SUN.x;
    vec2 s = (b.zw - p.z) / SUN.z;
    float enter = max(max(min(u.x, u.y), min(s.x, s.y)), 0.02);
    float leave = min(min(max(u.x, u.y), max(s.x, s.y)), reach);
    light *= 1.0 - smoothstep(0.0, 0.25, leave - enter);
  }
  if (ball.w > 0.0) {
    vec3 to = ball.xyz - p;
    float along = max(dot(to, SUN), 0.0);
    float away = length(to - SUN * along);
    light *= smoothstep(ball.w * 0.8, ball.w * 1.15 + along * 0.05, away);
    // It also hides the sky right under it.
    light *= 0.35 + 0.65 * smoothstep(0.2, 1.6, length(to.xz) + max(to.y - ball.w, 0.0));
  }
  return light;
}
float shade(vec3 normal, float sun) {
  return 0.17 + 0.1 * normal.y + 0.98 * max(dot(normal, SUN), 0.0) * sun;
}
vec3 colored(vec3 fill, vec3 ink, float light, float z) {
  float fog = exp(-max(z - 6.0, 0.0) / 62.0);
  float rest = exp(-max(z - 80.0, 0.0) / 14.0);
  vec3 lit = mix(fill * 0.7, ink, clamp(light, 0.0, 1.15) * 0.86);
  vec3 far = mix(vec3(0.034, 0.038, 0.07), mix(fill, ink, 0.14), 0.75 * rest);
  return mix(far, lit, fog);
}
@end

// ---------------------------------------------------------------- the road and the land

@vs ground_vs
@glsl_options fixup_clipspace
@msl_options fixup_clipspace
@include_block world
@include_block noise
// Across, metres from the first row, 1 for the land.
in vec3 place;
out vec3 at;
out vec3 up;
out vec3 ink;
out vec3 fill;
out vec2 look; // depth, location

float land_at(vec2 p, vec2 biome) {
  float side = abs(p.x) - 4.4;
  float share = biome.y;
  if (biome.x == 1.0) {
    float n = noise(vec2(p.x * 0.16 + 9.0, p.y * 0.06));
    float wall = 13.0 + noise(vec2(p.x * 0.1, p.y * 0.035)) * 13.0;
    return -9.0 + share * smoothstep(1.5, 7.0 + n * 5.0, side) * wall + n * 1.5;
  }
  if (biome.x == 2.0) return -10.0;
  if (biome.x == 4.0) return -9.0 + noise(p * 0.2) * 2.0;
  if (biome.x == 5.0) {
    float t = clock.z;
    return -4.4 + share * (sin(p.x * 0.27 + t * 1.1) * 0.9
      + sin(p.y * 0.26 - t * 1.6 + p.x * 0.12) * 1.5
      + sin(p.y * 0.71 + p.x * 0.5 + t * 2.1) * 0.3);
  }
  if (biome.x == 6.0) return -3.2 + noise(p * vec2(0.12, 0.09)) * 1.8;
  if (biome.x == 7.0) return -400.0;
  return -7.5 + noise(p * vec2(0.11, 0.07)) * 6.5 + noise(p * vec2(0.37, 0.29)) * 1.4
    + share * min(9.0, side * 0.12);
}

void main() {
  float s = eye.w + place.y;
  vec4 road = track_at(s);
  vec2 biome = biome_at(s);
  int color = int(biome.x) * 8 + (place.z > 0.5 ? 4 : 0);
  ink = colors[color].rgb;
  fill = colors[color + 1].rgb;
  float y = road.x;
  at = vec3(place.x, 0.0, s);
  up = vec3(0.0, 1.0, 0.0);
  if (place.z > 0.5) {
    float h = land_at(vec2(place.x, s), biome);
    y += h - road.y;
    at.y = h - road.y;
    up = normalize(vec3(
      h - land_at(vec2(place.x + 1.0, s), biome), 1.0, h - land_at(vec2(place.x, s + 1.0), biome)));
  }
  gl_Position = project(bend(vec3(place.x, y, s), s));
  look = vec2(s - eye.z, biome.x);
}
@end

@fs ground_fs
@include_block light
in vec3 at;
in vec3 up;
in vec3 ink;
in vec3 fill;
in vec2 look;
out vec4 color;

void main() {
  float side = abs(at.x);
  float sun = sunlight(at, look.x);
  if (side > 4.05 || at.y != 0.0) {
    // Flat faces show the shape of the hills better than smooth ones.
    vec3 face = normalize(cross(dFdx(at), dFdy(at)));
    if (face.y < 0.0) face = -face;
    vec3 normal = normalize(mix(normalize(up), face, 0.6));
    float light = shade(normal, sun) * 0.62;
    if (look.y == 5.0) light += 0.3 * smoothstep(-3.2, -1.6, at.y);
    color = vec4(colored(fill, ink, light, look.x), 0.0);
    return;
  }
  float su = width_of(at.x);
  float ss = width_of(at.z);
  float rush = arches.z;
  float window = max(ss * 1.5, 0.05 + rush * 0.8);
  float light = 0.05 + 0.25 * max(SUN.y, 0.0) * sun;
  float tint = 0.0;
  for (int i = 0; i < BLOCKERS; i++) {
    if (blocker_info[i].y < 0.5) continue;
    vec4 b = blockers[i];
    float inside = min(min(at.x - b.x, b.y - at.x), min(at.z - b.z, b.w - at.z));
    if (inside > 0.0 && b.y - b.x > 0.3) discard;
    float rim = 1.0 - smoothstep(0.2, 0.2 + max(ss, su), -inside);
    light = mix(light, 0.95, rim);
    tint = max(tint, rim);
  }
  // Plates of the road have seams, and the lanes are painted.
  light += 0.05 * stripes(at.z - 3.0, 12.0, 6.0, window) * (1.0 - rush);
  light *= 1.0 - 0.5 * stripes(at.z, 3.0, 0.12, window);
  float lane = band(side, 1.94, 2.06, su * 1.5 + 0.02);
  float dash = band(at.x, -0.09, 0.09, su * 1.5 + 0.02) * stripes(at.z - 3.5, 12.0, 7.0, window);
  float paint = max(0.3 * lane, 0.75 * dash) * (0.45 + 0.55 * sun);
  light = max(light, paint);
  // Less sky is seen from the foot of the rail.
  light *= mix(0.55, 1.0, smoothstep(0.0, 0.9, 4.0 - side));
  if (arrows.y > arrows.x) {
    float zone = band(at.z, arrows.x, arrows.y, window) * step(side, 3.6);
    float mark = stripes(at.z + side * 0.5, 2.0, 1.0, max(window, 0.1));
    light = mix(light, 0.95, zone * mark);
    tint = max(tint, zone * mark);
  }
  color = vec4(colored(
    mix(fill, danger.rgb * 0.18, tint), mix(ink, danger.rgb, tint), light, look.x), 0.0);
}
@end

@program ground ground_vs ground_fs

// ---------------------------------------------------------------- boxes

@vs box_vs
@glsl_options fixup_clipspace
@msl_options fixup_clipspace
@include_block world
in vec3 corner;
in vec3 face;
in vec4 across; // left, right, bottom, top
in vec4 along;  // from, to, kind, 1 when the heights do not follow the road
in vec4 paint;  // pair of colors, light, share of the danger color, unused
out vec3 at;
out vec3 inside;
flat out vec3 size;
flat out vec3 normal;
flat out vec3 ink;
flat out vec3 fill;
flat out vec4 kind; // kind, light, danger, unused
out float depth;

void main() {
  size = vec3(across.y - across.x, across.w - across.z, along.y - along.x);
  inside = corner * size;
  vec3 p = vec3(across.x, across.z, along.x) + inside;
  vec4 road = track_at(p.z);
  normal = face;
  int color = int(paint.x) * 2;
  ink = colors[color].rgb;
  fill = colors[color + 1].rgb;
  kind = vec4(along.z, paint.y, paint.z, 0.0);
  float y = along.w > 0.5 ? p.y : p.y + road.x;
  at = vec3(p.x, y - road.x, p.z);
  depth = p.z - eye.z;
  // Things on the road keep their form, long ones follow the bend.
  bool whole = along.z == 0.0 || along.z == 2.0 || along.z == 4.0;
  gl_Position = project(bend(vec3(p.x, y, p.z), whole ? (along.x + along.y) * 0.5 : p.z));
}
@end

@fs box_fs
@include_block light
in vec3 at;
in vec3 inside;
flat in vec3 size;
flat in vec3 normal;
flat in vec3 ink;
flat in vec3 fill;
flat in vec4 kind;
in float depth;
out vec4 color;

#define RAIL 1.0
#define OBSTACLE 2.0
#define PIT 3.0
#define CHECKER 4.0
#define DECK 5.0

void main() {
  vec3 facing = normal;
  float type = kind.x;
  float light = kind.y;
  if (type == PIT) {
    if (normal.y > 0.5) discard;
    // The walls of a hole, darker with every metre.
    light = 0.42 * exp(at.y * 0.8) * (abs(normal.x) > 0.5 ? 0.55 : 1.0);
    light = max(light, 0.8 * step(-0.14, at.y));
    color = vec4(colored(vec3(0.02), ink, light, depth), 0.0);
    return;
  }
  // Long things are made of pieces, and their joints must not be seen.
  bool long_one = type == RAIL || type == DECK;
  vec3 rest = min(inside, size - inside) + abs(normal) * 100.0;
  if (long_one) rest.z = 100.0;
  float nearest = min(rest.x, min(rest.y, rest.z));
  float pixel = max(max(width_of(inside.x), width_of(inside.y)), width_of(inside.z));
  float edge = min(0.09, 0.12 * min(size.x, size.y));
  float rim = (1.0 - smoothstep(edge, edge + pixel, nearest)) * min(1.0, edge / pixel);
  if (type == OBSTACLE) {
    float x = abs(normal.x) > 0.5 ? at.z : at.x;
    float y = abs(normal.y) > 0.5 ? at.z : at.y;
    float stripe = stripes(x + y * 1.1, 0.87, 0.435, max(pixel * 2.0, 0.03));
    light *= mix(0.62, 1.0, stripe);
  } else if (type == CHECKER) {
    vec2 square = floor(vec2(at.x * 2.0, at.y * 2.2));
    light *= mod(square.x + square.y, 2.0) < 1.0 ? 0.4 : 1.1;
  } else if (type == RAIL) {
    light *= 0.86 + 0.14 * stripes(at.z - 3.0, 4.0, 2.0, max(pixel * 2.0, 0.1 + arches.z));
  }
  float sun = sunlight(at + normal * 0.06, depth);
  float shaded = light * shade(normal, sun);
  shaded = max(shaded, light * rim * (type == OBSTACLE ? 0.95 : 0.5 + 0.35 * sun));
  // Light falls off down a wall, so that a large side is not one flat color.
  if (abs(normal.y) < 0.5) shaded *= 0.78 + 0.3 * clamp(inside.y / size.y, 0.0, 1.0);
  // The foot of a thing is darker, so it stands on the road.
  if (abs(normal.y) < 0.5) shaded *= mix(0.6, 1.0, smoothstep(0.0, 0.7, at.y + 0.1));
  color = vec4(colored(
    mix(fill, danger.rgb * 0.18, kind.z), mix(ink, danger.rgb, kind.z), shaded,
    depth * mix(1.0, 0.5, kind.z)), 0.0);
}
@end

@program box box_vs box_fs

// ---------------------------------------------------------------- balls, boulders, sparks

@vs orb_vs
@glsl_options fixup_clipspace
@msl_options fixup_clipspace
@include_block world
in vec3 point;
in vec4 where; // across, height, s, 1 when the height does not follow the road
in vec4 shape; // size across, size up, kind, light
in vec4 tone;  // color, 1 when it belongs to the ball
out vec3 normal;
out vec3 at;
flat out vec4 kind;
flat out vec4 paint;
out float depth;

void main() {
  vec3 p = point;
  if (shape.z == 2.0) {
    // A spark is a turning crystal.
    p /= abs(p.x) + abs(p.y) + abs(p.z);
    float a = clock.x * 2.4 + where.z;
    p.xz = vec2(p.x * cos(a) - p.z * sin(a), p.x * sin(a) + p.z * cos(a));
  }
  normal = point;
  vec4 road = track_at(where.z);
  vec3 place = vec3(where.x, where.y + (where.w > 0.5 ? 0.0 : road.x), where.z)
    + p * vec3(shape.x, shape.y, shape.x);
  at = vec3(place.x, place.y - road.x, place.z);
  depth = place.z - eye.z;
  kind = vec4(shape.zw, 0.0, 0.0);
  paint = tone;
  // All of it stands on one point of the road, or a bend would crush it.
  gl_Position = project(bend(place, where.z));
  if (shape.z == 0.0) {
    // The ball stays round at the side of the view, where a wide lens would stretch it.
    vec4 middle = project(bend(place - p * shape.x, where.z));
    gl_Position.xy = (middle.xy / middle.w + p.xy * shape.x * lens.xy / middle.w) * gl_Position.w;
  }
}
@end

@fs orb_fs
@include_block light
layout(binding = 2) uniform ball_params {
  vec4 roll0;
  vec4 roll1;
  vec4 roll2;
  vec4 ball_color;
  vec4 second_color;
};
layout(binding = 0) uniform textureCube pattern_tex;
layout(binding = 0) uniform sampler pattern_smp;
in vec3 normal;
in vec3 at;
flat in vec4 kind;
flat in vec4 paint;
in float depth;
out vec4 color;

void main() {
  vec3 n = normalize(normal);
  if (kind.x == 0.0) {
    // The ball. Its axes have z towards the player.
    vec3 v = vec3(n.x, n.y, -n.z);
    vec3 own = vec3(
      roll0.x * v.x + roll1.x * v.y - roll2.x * v.z,
      roll0.y * v.x + roll1.y * v.y - roll2.y * v.z,
      roll0.z * v.x + roll1.z * v.y - roll2.z * v.z);
    vec2 sampled = texture(samplerCube(pattern_tex, pattern_smp), own).rg;
    float diffuse = clamp(dot(v, vec3(-0.45, 0.68, 0.55)), 0.0, 1.0);
    float shine = pow(clamp(dot(v, vec3(-0.27, 0.42, 0.87)), 0.0, 1.0), 26.0) * 0.9;
    float rim = pow(1.0 - clamp(v.z, 0.0, 1.0), 3.0) * 0.35;
    float light = sampled.x * (0.24 + 0.86 * diffuse) + shine + rim;
    vec3 ink = mix(second_color.rgb, ball_color.rgb, sampled.y * (1.0 - min(1.0, shine)));
    color = vec4(ink * clamp(light, 0.0, 1.0) * kind.y, 1.0);
    return;
  }
  if (kind.x >= 2.0) {
    // Sparks and splinters shine on their own.
    vec3 flat_face = normalize(cross(dFdx(at), dFdy(at)));
    float facet = 0.55 + 0.45 * abs(dot(flat_face, SUN));
    color = vec4(paint.rgb * (kind.x == 2.0 ? facet : 1.0) * kind.y, 0.5);
    return;
  }
  float sun = sunlight(at + n * 0.06, depth);
  color = vec4(colored(danger.rgb * 0.18, danger.rgb, 1.1 * shade(n, sun), depth * 0.5), 0.0);
}
@end

@program orb orb_vs orb_fs

// ---------------------------------------------------------------- the sky

@vs sky_vs
in vec2 corner;
out vec2 uv;
void main() {
  uv = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}
@end

@fs sky_fs
@include_block noise
layout(binding = 1) uniform sky_params {
  // width / focal, height / focal, share of the horizon from the top, unused
  vec4 view;
  // turn, radius of the planets, their elevation, 1 when the void is near
  vec4 planets;
  // Lean of the view, the same as for the world
  vec4 lean;
  // time, 1 with reduced motion, points of the screen in a radian, unused
  vec4 stars;
  vec4 sky_ink;
  vec4 sky_fill;
};
in vec2 uv;
out vec4 color;

float haze(vec2 p) {
  float falloff = planets.w > 0.5 ? abs(p.y) * (p.y < 0.0 ? 9.0 : 6.0) : max(0.0, p.y) * 6.0;
  float nebula = noise(vec2(p.x * 3.1 + p.y * 2.0, p.y * 5.0 - p.x)) * noise(p * vec2(9.0, 13.0));
  return 0.17 * exp(-falloff) + max(0.0, nebula - 0.27) * 0.45;
}

float planet(vec2 p, float where, float size, float height, float kind, float light) {
  float a = p.x - where;
  a -= 6.2831853 * floor(a / 6.2831853 + 0.5);
  float radius = planets.y * size;
  vec2 q = vec2(a, p.y - planets.z * height) / radius;
  float rr = dot(q, q);
  float blur = fwidth(q.x) + 1e-4;
  if (rr < 1.1) {
    float z = sqrt(max(0.0, 1.0 - rr));
    float lit = clamp(dot(vec3(q, z), vec3(-0.55, 0.6, 0.42)), 0.0, 1.0);
    float surface;
    if (kind == 1.0) {
      surface = 0.7 + 0.3 * sin(q.y * 17.0 + noise(vec2(q.x * 2.0 + 3.0, q.y * 5.0)) * 4.0);
    } else {
      surface = 0.62 + 0.5 * noise(q * 4.0 / (z + 0.35) + vec2(8.0 + kind * 9.0, 3.0));
      surface *= 1.0 - 0.45 * smoothstep(0.66, 0.76, noise(q * 8.0 + vec2(30.0, 0.0)));
    }
    light = mix(light, 0.02 + lit * surface * 0.72, 1.0 - smoothstep(1.0 - blur, 1.0 + blur, length(q)));
  }
  if (kind == 1.0) {
    float e = length(vec2(q.x + q.y * 0.35, q.y * 3.6));
    if (e > 1.35 && e < 2.1 && (rr >= 1.0 || q.y < 0.0)) {
      float wave = sin(e * 24.0);
      light = 0.35 + 0.4 * wave * wave;
    }
  }
  return light;
}

void main() {
  vec2 screen = vec2(uv.x - 0.5, view.z - (1.0 - uv.y));
  float across = screen.x * view.x;
  vec2 q = vec2(across, screen.y * view.y) - lean.zw;
  vec2 p = vec2(lean.x * q.x - lean.y * q.y, lean.y * q.x + lean.x * q.y) + lean.zw;
  p.x += planets.x;
  float light = haze(p);
  vec2 cell = floor(p * stars.z / 9.0);
  float star = hash2(cell);
  if (star > 0.991) {
    vec2 rest = fract(p * stars.z / 9.0) - 0.5;
    float size = 0.35 + 0.65 * hash2(cell.yx);
    float beat = stars.y > 0.5 ? 1.0 : 0.75 + 0.25 * sin(stars.x * 2.0 + star * 900.0);
    light = max(light, size * beat * (1.0 - smoothstep(0.06, 0.12 + 0.2 * size, length(rest))));
  }
  light = planet(p, 0.16, 1.0, 1.0, 0.0, light);
  light = planet(p, 2.4, 0.55, 1.15, 1.0, light);
  light = planet(p, 4.5, 0.75, 0.9, 2.0, light);
  color = vec4(mix(sky_fill.rgb, sky_ink.rgb, light * 0.72), 0.5);
}
@end

@program sky sky_vs sky_fs

// ---------------------------------------------------------------- characters

@block letters
// Characters that lie on the things of the world. The ray of a pixel meets a surface, and the place
// there, in metres, says which character it is. So a character belongs to its place for good: far
// away it is a point, and on the way to the player the same one grows and becomes sharp. When the
// world stands still, so does every character.
layout(binding = 3) uniform ink_params {
  // Pixels of a character one metre away, the least width of a point, width of a character in
  // metres, its height for a width of one
  vec4 grain;
  // Least metres between rows, so that they do not blink at speed; rows of the atlas: normal,
  // large, all of it
  vec4 pace;
  // Characters in the atlas, size of the large ones, width of the atlas in characters, width of
  // a normal character
  vec4 sheet;
};
layout(binding = 1) uniform texture2D glyphs_tex;
layout(binding = 2) uniform texture2D shades_tex;
layout(binding = 0) uniform sampler smooth_smp;
layout(binding = 1) uniform sampler sharp_smp;

// Place on the surface with y up in the character; which axis goes along the road: 0 is y, 1 is x,
// 2 is none; how heavy the characters are. Gives how much ink there is, and how much of a
// character the point has become.
vec2 letters(vec2 p, int road_axis, float depth, float heavy) {
  vec2 gx = vec2(dFdx(p.x), dFdy(p.x));
  vec2 gy = vec2(dFdx(p.y), dFdy(p.y));
  float area = abs(gx.x * gy.y - gx.y * gy.x);
  // Metres in a pixel.
  vec2 pixel = max(vec2(
    road_axis == 1 ? length(gx) : area / max(length(gy), 1e-7),
    road_axis == 0 ? length(gy) : area / max(length(gx), 1e-7)), vec2(1e-6));
  float width = max(grain.x / max(depth, 0.3), grain.y);
  vec2 size = max(vec2(width, width * grain.w) * pixel, vec2(grain.z, grain.z * grain.w));
  vec2 spaced = size;
  if (road_axis == 0) spaced.y = max(size.y, pace.x);
  if (road_axis == 1) spaced.x = max(size.x, pace.x);
  size = min(spaced, size * 2.0);
  // Far away there is no room for all of them: every second one waits as nothing and grows between
  // its neighbours, which stay where they are.
  vec2 base = vec2(grain.z, grain.z * grain.w);
  vec2 level = max(log2(spaced / base), vec2(0.0));
  vec2 whole = floor(level);
  vec2 part = level - whole;
  vec2 cell = base * exp2(whole);
  size *= 1.0 - 0.22 * sin(part * 3.1415927);
  vec2 young = 1.0 - smoothstep(vec2(0.15), vec2(0.75), part);
  vec2 q = p / cell;
  vec2 even = 2.0 * floor(q * 0.5 + 0.5);
  vec2 odd = 2.0 * floor(q * 0.5) + 1.0;
  float crystal = smoothstep(grain.y * 1.25, grain.y * 2.5, width);
  float ink = 0.0;
  for (int i = 0; i < 4; i++) {
    bvec2 is_odd = bvec2((i & 1) == 1, i > 1);
    vec2 index = vec2(is_odd.x ? odd.x : even.x, is_odd.y ? odd.y : even.y);
    float grown = (is_odd.x ? young.x : 1.0) * (is_odd.y ? young.y : 1.0);
    if (grown < 0.03) continue;
    vec2 spot = (p - index * cell) / (size * grown);
    if (max(abs(spot.x), abs(spot.y)) >= 0.5) continue;
    float blur = 0.8 / (width * grown);
    float point = 1.0 - smoothstep(0.46 - blur, 0.46 + blur, length(spot));
    float shape = 0.0;
    if (crystal > 0.0) {
      float dense = clamp(heavy + (hash2(index * exp2(whole)) - 0.5) * 0.45, 0.0, 1.0);
      float glyph = floor(
        textureLod(sampler2D(shades_tex, sharp_smp), vec2(dense, 0.5), 0.0).r * 255.0 + 0.5);
      bool large = width * grown > sheet.w * 1.4;
      float drawn = large ? sheet.y : 1.0;
      shape = textureLod(sampler2D(glyphs_tex, smooth_smp), vec2(
        (glyph + spot.x + 0.5) * drawn / (sheet.x * sheet.z),
        ((large ? pace.z : pace.y) + (0.5 - spot.y) * drawn) / pace.w), 0.0).r;
    }
    ink = max(ink, mix(point, shape, crystal) * min(1.0, grown * 2.0));
  }
  // At the horizon only the picture is left.
  return vec2(ink * (1.0 - smoothstep(55.0, 110.0, depth)), crystal);
}
@end

@fs ground_ink_fs
@include_block light
@include_block noise
@include_block letters
in vec3 at;
in vec3 up;
in vec3 ink;
in vec3 fill;
in vec2 look;
out vec4 color;
void main() {
  bool land = abs(at.x) > 4.05 || at.y != 0.0;
  vec2 seen = letters(at.xz, 0, look.x, land ? 0.55 : 0.52);
  if (!land) {
    for (int i = 0; i < BLOCKERS; i++) {
      vec4 b = blockers[i];
      if (blocker_info[i].y > 0.5 && b.y - b.x > 0.3
        && min(min(at.x - b.x, b.y - at.x), min(at.z - b.z, b.w - at.z)) > 0.0) discard;
    }
  }
  color = vec4(seen, 0.0, 1.0);
}
@end
@program ground_ink ground_vs ground_ink_fs

@fs box_ink_fs
@include_block noise
@include_block letters
in vec3 at;
in vec3 inside;
flat in vec3 size;
flat in vec3 normal;
flat in vec3 ink;
flat in vec3 fill;
flat in vec4 kind;
in float depth;
out vec4 color;
void main() {
  // Written the same way for all sides, or the size of a pixel would be wrong.
  vec2 p = abs(normal.x) > 0.5 ? vec2(at.z * normal.x, at.y)
    : abs(normal.y) > 0.5 ? vec2(at.x, at.z * normal.y) : at.xy;
  int axis = abs(normal.x) > 0.5 ? 1 : abs(normal.y) > 0.5 ? 0 : 2;
  vec2 seen = letters(p, axis, depth, 0.66);
  if (kind.x == 3.0 && normal.y > 0.5) discard;
  color = vec4(seen, 0.0, 1.0);
}
@end
@program box_ink box_vs box_ink_fs

@fs orb_ink_fs
@include_block noise
@include_block letters
in vec3 normal;
in vec3 at;
flat in vec4 kind;
flat in vec4 paint;
in float depth;
out vec4 color;
void main() {
  // Only a boulder is a thing of the world, the ball and the sparks have their own look.
  vec2 seen = letters(at.xy, 2, depth, 0.66);
  if (kind.x != 1.0) discard;
  color = vec4(seen, 0.0, 1.0);
}
@end
@program orb_ink orb_vs orb_ink_fs

@vs ascii_vs
in vec2 corner;
out vec2 uv;
void main() {
  uv = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}
@end

// Lays the characters over the picture. The world has its own ones, the ball and the sky get them here.
@fs ascii_fs
layout(binding = 0) uniform ascii_params {
  // Size of the screen, size of a character, pixels
  vec4 screen;
  // Characters in the atlas, its width in characters, its height in rows, unused
  vec4 atlas;
  // Calm, 1 when rows of the picture go from the top, unused
  vec4 state;
};
layout(binding = 0) uniform texture2D scene_tex;
layout(binding = 1) uniform texture2D glyphs_tex;
layout(binding = 2) uniform texture2D shades_tex;
layout(binding = 3) uniform texture2D ink_tex;
layout(binding = 0) uniform sampler smooth_smp;
layout(binding = 1) uniform sampler sharp_smp;
in vec2 uv;
out vec4 color;

vec2 turned(vec2 pixel) {
  vec2 q = pixel / screen.xy;
  if (state.y < 0.5) q.y = 1.0 - q.y;
  return q;
}
vec4 scene_at(vec2 pixel) {
  return textureLod(sampler2D(scene_tex, smooth_smp), turned(pixel), 0.0);
}
float light_of(vec3 c) { return max(c.r, max(c.g, c.b)); }
vec3 point_ink(vec3 c, float light) {
  vec3 pure = c / max(light, 0.02);
  return min(c * 1.22, pure * 0.96) + pure * 0.012;
}

vec3 ball_at(vec2 pixel, vec3 behind) {
  vec2 corner = floor(pixel / screen.zw) * screen.zw;
  vec2 inside = (pixel - corner) / screen.zw;
  vec4 mean = scene_at(corner + screen.zw * 0.5);
  if (mean.a < 0.8) return behind;
  float light = light_of(mean.rgb);
  float glyph = floor(textureLod(sampler2D(shades_tex, sharp_smp), vec2(light, 0.5), 0.0).r * 255.0 + 0.5);
  float shape = textureLod(sampler2D(glyphs_tex, smooth_smp),
    vec2((glyph + inside.x) / (atlas.x * atlas.y), inside.y / atlas.z), 0.0).r;
  return mix(behind, mean.rgb / max(light, 0.02) * (0.2 + 0.8 * light), shape);
}

vec3 sky_at(vec2 pixel, vec3 behind) {
  vec2 size = screen.zw * 0.5;
  vec2 corner = floor(pixel / size) * size;
  vec4 mean = scene_at(corner + size * 0.5);
  float light = light_of(mean.rgb);
  float radius = 0.3 + 0.22 * sqrt(light);
  float blur = 0.75 / size.x;
  float point = 1.0 - smoothstep(radius - blur, radius + blur, length((pixel - corner) / size - 0.5));
  return mix(behind, point_ink(mean.rgb, light), point);
}

void main() {
  vec2 pixel = vec2(uv.x, 1.0 - uv.y) * screen.xy;
  vec4 spot = scene_at(pixel);
  vec3 result;
  if (spot.a > 0.8) {
    result = ball_at(pixel, spot.rgb * 0.36);
  } else if (spot.a > 0.25) {
    result = sky_at(pixel, spot.rgb * 0.7);
  } else {
    vec2 seen = textureLod(sampler2D(ink_tex, sharp_smp), turned(pixel), 0.0).rg;
    float light = light_of(spot.rgb);
    vec3 pure = spot.rgb / max(light, 0.02);
    vec3 ink = mix(point_ink(spot.rgb, light), pure * (0.1 + 0.9 * pow(light, 0.62)), seen.y);
    result = mix(spot.rgb * mix(0.84, 0.4, seen.y), ink, seen.x * mix(1.0, state.x, seen.y));
  }
  color = vec4(result, 1.0);
}
@end

@program ascii ascii_vs ascii_fs
