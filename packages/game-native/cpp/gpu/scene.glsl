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

@block land
float land_at(vec2 p, vec2 biome) {
  float side = abs(p.x) - 4.4;
  float share = biome.y;
  if (biome.x == 1.0) {
    // Layers of stone: every one is a cliff with a ledge over it. The river has cut bays in them.
    float n = noise(vec2(p.x * 0.05 + 9.0, p.y * 0.045));
    float wall = 17.0 + noise(vec2(p.x * 0.07, p.y * 0.03)) * 17.0;
    float h = smoothstep(0.5 + n * 5.0, 13.0 + n * 14.0, side) * wall;
    h += (noise(p * vec2(0.3, 0.22)) - 0.5) * 2.4 * smoothstep(2.0, 6.0, side);
    float layer = max(h, 0.0) / 4.6;
    h = (floor(layer) + smoothstep(0.35, 0.8, fract(layer))) * 4.6;
    return -9.0 + share * h + n * 1.5;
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
  // Low dunes, and a ridge of mountains behind them.
  float ridge = 1.0 - abs(2.0 * noise(p * vec2(0.045, 0.036) + 40.0) - 1.0);
  ridge = ridge * ridge * 24.0 + noise(p * vec2(0.21, 0.17)) * 4.0;
  return -6.5 + noise(p * vec2(0.09, 0.06)) * 4.5 + noise(p * vec2(0.37, 0.29)) * 0.7
    + share * smoothstep(12.0, 48.0, side) * ridge;
}

// The land where two locations meet, by its own height and by what it is.
struct Land {
  float height;
  float other;  // the neighbour
  float mixed;  // how much of the neighbour there is, up to 0.5 at the border
  float water;  // 1 for the water
  float road;   // how much of its color the road takes, up to 0.5
  float brink;  // how near the edge of the void is, from 0 to 1
};
Land meeting(vec2 p, vec2 biome) {
  Land land = Land(0.0, biome.x, 0.0, biome.x == 5.0 ? 1.0 : 0.0, 0.0, 0.0);
  // The share grows with the distance to the border as a smoothstep over 45 metres.
  float away = 45.0 * (0.5 - sin(asin(clamp(1.0 - 2.0204 * biome.y, -1.0, 1.0)) / 3.0));
  if (away < 32.0) {
    land.other = biome_at(p.y - away - 2.0).x;
    if (land.other == biome.x) land.other = biome_at(p.y + away + 2.0).x;
  }
  if (land.other == biome.x) {
    land.height = land_at(p, biome);
    return land;
  }
  land.mixed = 0.5 * (1.0 - smoothstep(0.0, 24.0, away));
  land.road = 0.5 * (1.0 - smoothstep(0.0, 16.0, away));
  if (biome.x == 7.0 || land.other == 7.0) {
    // The world is broken off, and pieces of the edge are missing.
    float solid = biome.x == 7.0 ? -away : away;
    vec2 real = biome.x == 7.0 ? vec2(land.other, biome.y) : biome;
    bool sea = real.x == 5.0;
    float torn = sea ? 5.0 * noise(vec2(p.x * 0.07, 3.0))
      : 13.0 * noise(vec2(p.x * 0.13 + 7.0, 3.0)) + 3.0 * noise(vec2(p.x * 0.7, 9.0));
    float left = solid + torn - 7.0;
    land.brink = 1.0 - smoothstep(0.0, sea ? 16.0 : 9.0, left);
    land.water = sea ? 1.0 : 0.0;
    land.mixed = 0.0;
    land.height = left < 0.0 ? -400.0 : land_at(p, real) - (sea ? 2.5 : 0.8) * land.brink * land.brink;
    return land;
  }
  float own = land_at(p, biome);
  if (biome.x == 5.0 || land.other == 5.0) {
    // The land goes down under the water, and the waves come up to it.
    bool sea = biome.x == 5.0;
    float dry = sea ? land_at(p, vec2(land.other, biome.y)) : own;
    float wet = sea ? own : land_at(p, vec2(5.0, biome.y));
    float way = clamp((sea ? away : -away) / 30.0 * 0.5 + 0.5 + 0.3 * (noise(p * 0.09 + 50.0) - 0.5), 0.0, 1.0);
    dry -= 11.0 * smoothstep(0.35, 0.95, way);
    wet -= 9.0 * (1.0 - smoothstep(0.05, 0.4, way));
    land.height = max(dry, wet);
    land.water = smoothstep(-0.25, 0.25, wet - dry);
    return land;
  }
  land.height = mix(own, land_at(p, vec2(land.other, biome.y)), land.mixed);
  return land;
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
  // 1 at the New Year, 1 when the world has colors, 1 for a square under snow without a road, unused
  vec4 decor;
};
const vec3 SNOW = vec3(0.88, 0.94, 1.0);
const vec3 GOLD = vec3(1.0, 0.78, 0.28);
// Colors of the lamps, toys and presents.
vec3 lamp_color(float i) {
  float k = mod(floor(i), 4.0);
  vec3 c = k < 0.5 ? vec3(1.0, 0.24, 0.22) : k < 1.5 ? GOLD
    : k < 2.5 ? vec3(0.3, 1.0, 0.45) : vec3(0.35, 0.65, 1.0);
  return mix(vec3(0.95), c, decor.y);
}
float twinkle(float seed) { return 0.72 + 0.28 * sin(arches.w * 1.6 + seed * 6.2831853); }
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
@include_block land
// Across, metres from the first row, 1 for the land.
in vec3 place;
out vec3 at;
out vec3 up;
out vec3 ink;
out vec3 fill;
out vec3 look; // depth, 1 for the land, its height
out vec4 made; // of layers of stone, of water, how near the void is, unused

void main() {
  float s = eye.w + place.y;
  vec4 road = track_at(s);
  vec2 biome = biome_at(s);
  int color = int(biome.x) * 8 + (place.z > 0.5 ? 4 : 0);
  ink = colors[color].rgb;
  fill = colors[color + 1].rgb;
  float y = road.x, h = 0.0;
  made = vec4(0.0);
  at = vec3(place.x, 0.0, s);
  up = vec3(0.0, 1.0, 0.0);
  if (place.z < 0.5) {
    Land land = meeting(vec2(20.0, s), biome);
    ink = mix(ink, colors[int(land.other) * 8].rgb, land.road);
    fill = mix(fill, colors[int(land.other) * 8 + 1].rgb, land.road);
  } else {
    Land land = meeting(vec2(place.x, s), biome);
    h = land.height;
    // The colors of both flow together, but the water keeps its own.
    float own = biome.x == 7.0 ? 0.0 : 1.0 - land.mixed;
    bool shore = biome.x == 5.0 || land.other == 5.0;
    if (shore && land.other != 7.0 && biome.x != 7.0) own = biome.x == 5.0 ? land.water : 1.0 - land.water;
    int near = int(land.other) * 8 + 4;
    ink = mix(colors[near].rgb, ink, own);
    fill = mix(colors[near + 1].rgb, fill, own);
    made = vec4((biome.x == 1.0 ? own : 0.0) + (land.other == 1.0 && biome.x != 1.0 ? 1.0 - own : 0.0),
      land.water, land.brink, 0.0);
    y += h - road.y;
    at.y = h - road.y;
    up = normalize(vec3(
      h - meeting(vec2(place.x + 1.0, s), biome).height, 1.0,
      h - meeting(vec2(place.x, s + 1.0), biome_at(s + 1.0)).height));
  }
  gl_Position = project(bend(vec3(place.x, y, s), s));
  look = vec3(s - eye.z, place.z, h);
}
@end

@fs ground_fs
@include_block light
@include_block noise
in vec3 at;
in vec3 up;
in vec3 ink;
in vec3 fill;
in vec3 look;
in vec4 made;
out vec4 color;

void main() {
  float side = abs(at.x);
  float sun = sunlight(at, look.x);
  if (decor.z > 0.5) {
    float drift = 0.5 + 0.5 * sin(at.x * 0.9 + sin(at.z * 0.5) * 1.3);
    color = vec4(colored(vec3(0.07, 0.1, 0.18), SNOW, 0.3 + 0.12 * drift + 0.3 * sun, look.x), 0.0);
    return;
  }
  if (side > 4.05 || at.y != 0.0) {
    // Flat faces show the shape of the hills better than smooth ones.
    vec3 face = normalize(cross(dFdx(at), dFdy(at)));
    if (face.y < 0.0) face = -face;
    vec3 normal = normalize(mix(normalize(up), face, 0.6));
    float light = shade(normal, sun) * 0.62;
    vec3 own = ink;
    if (made.x > 0.0) {
      // Every layer of the cliffs has its own tone. The bands are thick, so they do not flicker.
      float wavy = look.z + noise(at.xz * vec2(0.13, 0.09)) * 1.2;
      float tall = max(width_of(wavy), 0.05);
      light *= mix(1.0,
        0.72 + 0.4 * stripes(wavy, 4.6, 1.9, tall) + 0.2 * stripes(wavy + 0.7, 2.3, 0.6, tall), made.x);
    }
    if (made.y > 0.0) {
      // Small ripples between the waves, foam on the crests, and the way of the moonlight.
      float window = max(width_of(at.x), width_of(at.z));
      float near = 1.0 - smoothstep(0.25, 1.1, window);
      float ripples = sin(at.x * 2.3 + at.z * 1.1 + arches.w * 1.9) + sin(at.z * 2.9 - at.x * 0.8 - arches.w * 2.3);
      light += made.y * (0.045 * ripples * near + 0.24 * smoothstep(-4.6, -2.4, look.z));
      float torn = noise(at.xz * vec2(0.9, 0.55) + 20.0);
      float foam = smoothstep(-3.3, -2.1, look.z) * smoothstep(0.42, 0.72, mix(0.5, torn, 0.35 + 0.65 * near));
      float path = exp(-abs(at.x - 0.12 * look.x) / (3.0 + 0.09 * look.x)) * smoothstep(8.0, 60.0, look.x);
      foam = max(foam, 0.5 * path * (0.55 + 0.45 * near * ripples * 0.5));
      // The surf on a shore, and the rapids where the ocean falls into the void.
      float surf = smoothstep(0.02, 0.3, made.y) * (1.0 - smoothstep(0.55, 0.98, made.y));
      foam = max(foam * made.y, surf * (0.5 + 0.5 * torn));
      float falls = noise(vec2(at.x * 1.7, at.z * 0.35 + 9.0));
      foam = max(foam, made.y * smoothstep(0.1, 0.85, made.z) * mix(smoothstep(0.35, 0.7, falls), 1.0, made.z * made.z));
      own = mix(own, mix(vec3(1.0), vec3(0.8, 0.96, 1.0), decor.y), foam);
      light = mix(light, 0.95, foam);
    }
    if (at.y < -14.0 && made.z > 0.0) {
      // The side of the broken world: layers of rock or falling water, lost in the dark below.
      float window = max(width_of(at.x), 0.05);
      float streaks = 0.35 + 0.65 * noise(vec2(at.x * 2.1, at.y * 0.05 + arches.w * 1.7));
      float layers = 0.4 + 0.6 * stripes(at.y + noise(at.xz * 0.2) * 3.0, 5.0, 2.6, max(width_of(at.y), 0.05));
      // There is bare rock under the grass and the snow.
      own = mix(own, vec3(0.62, 0.45, 0.34), 0.75 * decor.y * (1.0 - made.y) * (1.0 - made.x));
      light = mix(0.55 * layers, 0.95 * mix(streaks, 0.6, smoothstep(0.3, 1.0, window)), made.y);
      color = vec4(mix(vec3(0.02, 0.024, 0.05), colored(fill, own, light, look.x), exp((at.y + 14.0) / 26.0)), 0.0);
      return;
    }
    color = vec4(colored(fill, own, light, look.x), 0.0);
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
in vec4 paint;  // pair of colors, light, share of the danger color, a number of its own
out vec3 at;
out vec3 inside;
flat out vec3 size;
flat out vec3 normal;
flat out vec3 ink;
flat out vec3 fill;
flat out vec4 kind; // kind, light, danger, a number of its own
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
  kind = paint.wyzw;
  kind.x = along.z;
  float y = along.w > 0.5 ? p.y : p.y + road.x;
  at = vec3(p.x, y - road.x, p.z);
  depth = p.z - eye.z;
  // Things on the road keep their form, long ones follow the bend.
  bool whole = along.z == 0.0 || along.z == 2.0 || along.z == 4.0 || along.z >= 6.0;
  gl_Position = project(bend(vec3(p.x, y, p.z), whole ? (along.x + along.y) * 0.5 : p.z));
}
@end

@fs box_fs
@include_block light
@include_block noise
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
#define BUILDING 6.0
#define GIFT 7.0

void main() {
  float type = kind.x;
  float light = kind.y;
  vec3 own = mix(ink, danger.rgb, kind.z);
  vec3 dark = mix(fill, danger.rgb * 0.18, kind.z);
  float shine = 0.0;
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
    // Sticks of candy.
    own = mix(own, SNOW, 0.8 * stripe * decor.x * decor.y);
  } else if (type == CHECKER) {
    vec2 square = floor(vec2(at.x * 2.0, at.y * 2.2));
    light *= mod(square.x + square.y, 2.0) < 1.0 ? 0.4 : 1.1;
  } else if (type == RAIL) {
    light *= 0.86 + 0.14 * stripes(at.z - 3.0, 4.0, 2.0, max(pixel * 2.0, 0.1 + arches.z));
  } else if (type == BUILDING && abs(normal.y) < 0.5) {
    // Windows are long along the road: short ones would flash by, each in its own frame.
    bool facade = abs(normal.x) > 0.5;
    vec2 cell = vec2(facade ? inside.z / 2.17 : inside.x / 1.25, inside.y / 1.5);
    vec2 number = floor(cell) + floor(kind.w * 9000.0) + (facade ? 0.0 : 40.0);
    vec2 q = fract(cell);
    float lit = step(0.62, hash2(number));
    float blur = max(fwidth(cell.x), fwidth(cell.y));
    float pane = smoothstep(0.14 - blur, 0.14 + blur, min(q.x, 1.0 - q.x))
      * smoothstep(0.22 - blur, 0.22 + blur, min(q.y, 1.0 - q.y));
    float far = smoothstep(0.3, 0.8, blur + arches.z * (facade ? 0.25 : 0.0));
    shine = mix(lit * pane * (0.55 + 0.45 * hash2(number.yx)), 0.17, far)
      * step(inside.y, size.y - 0.7);
    vec3 glass = hash2(number + 7.0) > 0.35 ? vec3(1.0, 0.8, 0.46) : vec3(0.6, 0.88, 1.0);
    own = mix(own, mix(own, glass, decor.y), min(1.0, shine * 2.0));
    // Some houses have a neon line on the corner by the road.
    if (kind.w > 0.7) {
      float corner = facade ? min(inside.z, size.z - inside.z) : min(inside.x, size.x - inside.x);
      float neon = (1.0 - smoothstep(0.16, 0.16 + pixel, corner)) * min(1.0, 0.16 / pixel + 0.3);
      own = mix(own, lamp_color(kind.w * 90.0), neon);
      shine = max(shine, neon * 0.95);
    }
  } else if (type == GIFT) {
    own = lamp_color(kind.w);
    dark = own * 0.2;
    vec3 middle = abs(inside - size * 0.5);
    float cross = min(abs(normal.x) > 0.5 ? 9.0 : middle.x, abs(normal.z) > 0.5 ? 9.0 : middle.z);
    float ribbon = 1.0 - smoothstep(0.13, 0.13 + pixel, cross);
    own = mix(own, kind.w == 1.0 ? lamp_color(0.0) : mix(vec3(0.95), vec3(1.0, 0.9, 0.62), decor.y), ribbon);
  }
  if (decor.x > 0.5 && type != OBSTACLE && type != GIFT) {
    if (type == RAIL && abs(normal.x) > 0.5 && size.y > 1.3) {
      // A garland on the rail. At speed it becomes a line of light.
      float number = floor(at.z / 1.6);
      vec2 to = vec2((fract(at.z / 1.6) - 0.5) * 1.6, inside.y - size.y + 0.3);
      float r = max(0.12, pixel);
      float bulb = 1.0 - smoothstep(r * 0.6, r * 1.5, length(to));
      float line = (1.0 - smoothstep(r * 0.6, r * 1.5, abs(to.y))) * 0.3;
      float melted = smoothstep(0.15, 0.6, pixel + arches.z * 0.55);
      float glow = mix(bulb * twinkle(number * 0.37), line, melted);
      own = mix(own, lamp_color(number), min(1.0, glow * 2.0));
      shine = max(shine, glow);
    } else if ((type == 0.0 || type == CHECKER) && abs(normal.z) > 0.5 && size.x > 6.0) {
      float number = floor(at.x / 0.8);
      vec2 to = vec2((fract(at.x / 0.8) - 0.5) * 0.8, inside.y - 0.16 - 0.1 * sin(at.x * 3.9));
      float r = max(0.12, pixel * 0.8);
      float glow = (1.0 - smoothstep(r * 0.6, r * 1.5, length(to))) * twinkle(number * 0.37);
      own = mix(own, lamp_color(number), min(1.0, glow * 2.0));
      shine = max(shine, glow);
    }
    // Snow lies on everything but the road.
    float lies = type == DECK ? 0.0 : normal.y > 0.5 ? 1.0 : abs(normal.y) < 0.5
      ? (1.0 - smoothstep(0.0, pixel, size.y - inside.y - 0.14 - 0.08 * sin((at.x + at.z) * 2.6)))
      : 0.0;
    lies *= min(1.0, 0.2 / pixel);
    own = mix(own, SNOW, lies);
    light = mix(light, 1.0, lies);
  }
  float sun = sunlight(at + normal * 0.06, depth);
  float shaded = light * shade(normal, sun);
  shaded = max(shaded, light * rim * (type == OBSTACLE ? 0.95 : 0.5 + 0.35 * sun));
  // Light falls off down a wall, so that a large side is not one flat color.
  if (abs(normal.y) < 0.5) shaded *= 0.78 + 0.3 * clamp(inside.y / size.y, 0.0, 1.0);
  // The foot of a thing is darker, so it stands on the road.
  if (abs(normal.y) < 0.5) shaded *= mix(0.6, 1.0, smoothstep(0.0, 0.7, at.y + 0.1));
  color = vec4(colored(dark, own, max(shaded, shine),
    depth * mix(1.0, 0.5, max(kind.z, min(1.0, shine)))), 0.0);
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
  if (shape.z == 4.0) {
    // The cap of a New Year toy sits on the ball: the tone is the way to it from the middle.
    vec3 axis = normalize(tone.xyz);
    vec3 side = normalize(cross(axis, abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    float r = length(p.xz);
    vec2 round = p.xz / max(r, 1e-4) * min(1.0, r * 1.5);
    float up = clamp(p.y * 1.5, -1.0, 1.0);
    normal = side * p.x + cross(axis, side) * p.z + axis * p.y;
    p = tone.xyz / shape.x + side * round.x + cross(axis, side) * round.y
      + axis * up * shape.y / shape.x;
    // The next line scales all three axes by the same size.
    p.y *= shape.x / shape.y;
  }
  vec3 place = vec3(where.x, where.y + (where.w > 0.5 ? 0.0 : road.x), where.z)
    + p * vec3(shape.x, shape.y, shape.x);
  at = vec3(place.x, place.y - road.x, place.z);
  depth = place.z - eye.z;
  kind = vec4(shape.zw, 0.0, 0.0);
  paint = tone;
  // All of it stands on one point of the road, or a bend would crush it.
  gl_Position = project(bend(place, where.z));
  if (shape.z == 0.0 || shape.z == 4.0) {
    // The ball stays round at the side of the view, where a wide lens would stretch it.
    vec3 away = p * vec3(shape.x, shape.y, shape.x);
    vec4 middle = project(bend(place - away, where.z));
    vec2 leaned = vec2(tilt.x * away.x - tilt.y * away.y, tilt.y * away.x + tilt.x * away.y);
    gl_Position.xy = (middle.xy / middle.w
      + (shape.z == 0.0 ? away.xy : leaned) * lens.xy / middle.w) * gl_Position.w;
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
    if (paint.w > 1.5) {
      // Glass of a toy: a window is reflected in it, and the edge glows.
      light = sampled.x * (0.4 + 0.6 * diffuse) + shine + rim * 1.6;
      light += 0.45 * smoothstep(0.72, 0.8, dot(v, normalize(vec3(0.5, -0.35, 0.75)))) * diffuse;
    }
    vec3 ink = mix(second_color.rgb, ball_color.rgb, sampled.y * (1.0 - min(1.0, shine)));
    color = vec4(ink * clamp(light, 0.0, 1.0) * kind.y, 1.0);
    return;
  }
  if (kind.x == 4.0) {
    float diffuse = clamp(dot(n, vec3(-0.45, 0.68, -0.55)), 0.0, 1.0);
    vec3 gold = mix(vec3(0.95), GOLD, decor.y);
    color = vec4(gold * min(1.0, 0.45 + 0.75 * diffuse) * kind.y, 1.0);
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

// ---------------------------------------------------------------- trees, rocks, crystals

@vs prop_vs
@glsl_options fixup_clipspace
@msl_options fixup_clipspace
@include_block world
@include_block noise
@include_block land
// All of them are turned on a lathe: the share of a turn and the number of the ring, 0 to 10.
in vec2 turn;
in vec4 where; // across, height over the land, s, 1 when the height is of the world
in vec4 shape; // radius, height, kind, a number of its own from 0 to 1
in vec4 tone;  // color, light
in vec4 extra; // snow, lamps, turns in 1000 seconds, how far a ring lies back
out vec3 at;
out vec3 round;   // way from the axis, share of the height
out vec2 surface; // metres around, metres up
out vec3 tier;    // height in a tier of a fir, share of a turn, how much the side looks up
flat out vec4 kind; // kind, its own number, radius, height
flat out vec4 paint;
flat out vec2 dress;
out float depth;

#define FIR 0.0
#define CRYSTAL 1.0
#define ROCK 2.0
#define COLUMN 3.0
#define RING 4.0
#define SHIP 5.0
#define STATION 6.0
#define BAUBLE 7.0
#define STAR 8.0

// A space station from its lower mast to the upper one: radius, height.
const vec2 STATION_SIDE[11] = vec2[11](
  vec2(0.0, 0.0), vec2(0.03, 0.05), vec2(0.04, 0.24), vec2(0.2, 0.3), vec2(0.26, 0.44),
  vec2(0.98, 0.5), vec2(0.98, 0.6), vec2(0.34, 0.66), vec2(0.2, 0.78), vec2(0.03, 0.82),
  vec2(0.0, 1.0));

// A stone: a ball with flat pieces broken off.
float broken(vec3 way, float seed) {
  float r = 1.0;
  for (int i = 0; i < 9; i++) {
    float k = float(i);
    vec3 n = vec3(hash2(vec2(k, seed)), hash2(vec2(k + 20.0, seed)), hash2(vec2(k + 40.0, seed))) - 0.5;
    r = min(r, (0.56 + 0.3 * hash2(vec2(k + 60.0, seed))) / max(dot(way, normalize(n + 0.001)), 0.05));
  }
  return r;
}

void main() {
  float ring = turn.y, t = ring / 10.0, type = shape.z;
  float angle = turn.x, radius = 1.0;
  tier = vec3(0.0, turn.x, 0.0);
  if (type == FIR) {
    // A trunk and four tiers of branches.
    float number = floor((ring - 2.0) * 0.5);
    bool top = mod(ring, 2.0) > 0.5;
    if (ring < 1.5) {
      radius = 0.1;
      t = ring * 0.12;
    } else if (ring > 8.5) {
      radius = 0.0;
      t = 1.0;
      tier.x = 1.0;
    } else {
      radius = (1.0 - number * 0.215) * (top ? 0.42 : 1.0);
      t = 0.1 + number * 0.215 + (top ? 0.24 : 0.0);
      tier.x = top ? 1.0 : 0.0;
      if (!top) t += 0.012 * cos(angle * 62.83185 + shape.w * 40.0);
    }
  } else if (type == CRYSTAL) {
    angle = floor(angle * 5.0 + 0.5) / 5.0;
    radius = t < 0.75 ? mix(1.0, 0.72, t / 0.75) : 0.72 * (1.0 - t) / 0.25;
  } else if (type == COLUMN) {
    radius = ring < 1.5 ? 1.3 : 0.92;
    if (ring < 1.5) t *= 0.6;
    if (ring > 9.5) radius = 0.0;
    // The top is broken off.
    if (ring > 8.5) t = 0.9 + 0.1 * sin(angle * 6.2831853 + shape.w * 9.0);
  } else if (type == STATION) {
    vec2 side = STATION_SIDE[int(ring + 0.5)];
    radius = side.x;
    t = side.y;
    tier.z = (t - 0.55) * 8.0;
  } else if (type == BAUBLE) {
    radius = sin(t * 3.1415927);
    t = 0.5 - 0.5 * cos(t * 3.1415927);
  }
  float a = angle * 6.2831853 + shape.w * 6.2831853;
  vec3 p = vec3(cos(a) * radius * shape.x, t * shape.y, sin(a) * radius * shape.x);
  round = vec3(cos(a), sin(a), t);
  if (type == CRYSTAL) p.xz += (vec2(shape.w, fract(shape.w * 7.0)) - 0.5) * p.y * 0.35;
  float spin = clock.x * 0.0062831853 * extra.z;
  if (type == ROCK) {
    float down = t * 3.1415927;
    vec3 way = vec3(cos(a) * sin(down), -cos(down), sin(a) * sin(down));
    p = way * broken(way, floor(shape.w * 900.0)) * shape.xyx;
    mat2 turned = mat2(cos(spin), sin(spin), -sin(spin), cos(spin));
    p.xz = turned * p.xz;
    way.xz = turned * way.xz;
    round = vec3(way.x, way.z, t);
    tier.z = way.y;
  } else if (type == RING) {
    // It stands across the road, or lies back.
    float b = t * 6.2831853, c = turn.x * 6.2831853;
    vec3 way = vec3(cos(c) * cos(b), sin(c) * cos(b), sin(b));
    p = vec3(cos(c) * shape.x, sin(c) * shape.x, 0.0) + way * shape.y * vec3(1.0, 1.0, 1.7);
    mat2 laid = mat2(cos(extra.w), sin(extra.w), -sin(extra.w), cos(extra.w));
    p.yz = laid * p.yz;
    way.yz = laid * way.yz;
    round = vec3(way.x, way.z, t);
    tier = vec3(cos(b), turn.x, way.y);
  } else if (type == SHIP) {
    // The nose looks along the road, the wings are wide and flat.
    float c = turn.x * 6.2831853;
    float wide = 0.3 * sqrt(t) + 0.7 * smoothstep(0.3, 0.92, t);
    float tall = 0.3 * sqrt(t) * (1.0 + 0.5 * pow(max(sin(c), 0.0), 6.0));
    if (ring > 9.5) wide = tall = 0.0;
    float share = min(ring / 9.0, 1.0);
    p = vec3(cos(c) * wide * shape.x, sin(c) * tall * shape.x, (0.5 - share) * shape.y);
    round = vec3(cos(c) * 0.35, 0.0, t);
    tier.z = sin(c);
  }
  if (type == STAR) {
    // Five rays, thicker in the middle.
    float ray = abs(fract(turn.x * 5.0) - 0.5) * 2.0;
    float r = sin(t * 3.1415927) * mix(0.42, 1.0, ray) * shape.x;
    float b = turn.x * 6.2831853 + 1.5707963;
    p = vec3(cos(b) * r, sin(b) * r, (t - 0.5) * shape.x * 0.6);
    round = vec3(0.0, -1.0, t);
  }
  vec4 road = track_at(where.z);
  float base = where.w > 0.5 ? where.y
    : road.x - road.y + meeting(where.xz, biome_at(where.z)).height + where.y;
  vec3 place = vec3(where.x, base, where.z) + p;
  at = vec3(place.x, place.y - road.x, place.z);
  surface = vec2(angle * 6.2831853 * shape.x * 0.7, p.y);
  if (type == STAR) surface = p.xy;
  if (type == RING) surface = vec2(turn.x * 6.2831853 * shape.x, t * 6.2831853 * shape.y);
  if (type == SHIP) surface = vec2(p.x, p.z + p.y);
  depth = place.z - eye.z;
  kind = vec4(type, shape.w, shape.xy);
  paint = tone;
  dress = extra.xy;
  gl_Position = project(bend(place, where.z));
}
@end

@fs prop_fs
@include_block light
@include_block noise
in vec3 at;
in vec3 round;
in vec2 surface;
in vec3 tier;
flat in vec4 kind;
flat in vec4 paint;
flat in vec2 dress;
in float depth;
out vec4 color;

void main() {
  vec3 out_way = normalize(vec3(round.x, tier.z, round.y) + 1e-4);
  vec3 face = normalize(cross(dFdx(at), dFdy(at)));
  if (dot(face, out_way) < 0.0) face = -face;
  float type = kind.x;
  vec3 ink = paint.rgb;
  float light = paint.w, shine = 0.0;
  float pixel = max(width_of(surface.x), width_of(surface.y));
  vec3 normal = face;
  if (type == 0.0) {
    normal = normalize(mix(vec3(round.x, 0.5, round.y), face, 0.35));
    bool trunk = round.z < 0.099;
    // Branches are light at their ends and dark at the trunk, so every tier is seen.
    float needles = noise(vec2(tier.y * 40.0 + 90.0, round.z * 46.0));
    light *= trunk ? 0.35 : mix(1.3, 0.38, smoothstep(0.0, 0.85, tier.x)) * (0.78 + 0.44 * needles);
    if (!trunk) {
      float lies = dress.x * (1.0 - smoothstep(0.24, 0.44, tier.x + (needles - 0.5) * 0.5));
      ink = mix(ink, SNOW, lies);
      light *= 1.0 + 0.35 * lies;
      if (dress.y > 0.0) {
        // A garland goes around, its lamps breathe one by one.
        float turns = round.z * 9.0 + tier.y;
        float count = max(5.0, floor(kind.z * 5.5 * (1.0 - floor(turns) / 11.0)));
        vec2 cell = vec2(tier.y * count, turns);
        vec2 number = floor(cell);
        vec2 to = (fract(cell) - 0.5)
          * vec2(6.2831853 * kind.z * (1.0 - round.z) / count, kind.w / 9.0);
        float r = max(0.13, pixel * 0.8);
        float seed = hash2(number + floor(kind.y * 100.0));
        float bulb = (1.0 - smoothstep(r * 0.7, r * 1.6, length(to))) * twinkle(seed);
        float wire = (1.0 - smoothstep(0.02, 0.05 + pixel, abs(to.y))) * 0.35;
        shine = max(bulb, wire) * dress.y;
        ink = mix(ink, mix(mix(vec3(0.95), GOLD, decor.y), lamp_color(seed * 4.0), step(wire, bulb)),
          min(1.0, shine * 1.8));
      }
    }
  } else if (type == 1.0) {
    // The edges of a crystal catch the light, and it glows from inside.
    shine = 0.12 + 0.34 * round.z * round.z;
    light *= 0.8 + 0.5 * abs(dot(face, vec3(0.3, 0.2, -0.93)));
  } else if (type == 2.0) {
    light *= 0.8 + 0.35 * noise(surface * 1.3 + 60.0);
  } else if (type == 3.0) {
    normal = normalize(mix(out_way, face, 0.4));
    light *= 0.75 + 0.25 * stripes(tier.y, 0.1, 0.06, max(width_of(tier.y) * 2.0, 0.01));
  } else if (type == 4.0) {
    // Plates of metal with a line of light inside. A wave of light runs around.
    normal = normalize(mix(out_way, face, 0.5));
    float plate = stripes(tier.y, 0.05, 0.043, max(width_of(tier.y) * 2.0, 0.002));
    float inner = smoothstep(0.25, 0.7, -tier.x);
    float wave = 0.5 + 0.5 * sin((tier.y * 3.0 - arches.w * 0.35 + kind.y) * 6.2831853);
    light *= 0.45 + 0.35 * plate;
    shine = inner * plate * (0.62 + 0.38 * wave) * dress.y;
    ink = mix(mix(ink, vec3(0.75, 0.8, 0.9), 0.5), mix(ink, vec3(0.3, 0.92, 1.0), decor.y * (1.0 - 0.6 * kind.y)), min(1.0, shine * 2.0));
  } else if (type == 5.0) {
    float engine = smoothstep(0.9, 0.96, round.z);
    ink = mix(ink, mix(vec3(0.95), vec3(0.4, 0.85, 1.0), decor.y), engine);
    shine = engine * (0.85 + 0.15 * sin(arches.w * 9.0 + kind.y * 40.0));
    // A line of light goes along the back.
    shine = max(shine, 0.5 * (1.0 - smoothstep(0.05, 0.05 + pixel, abs(surface.x))) * step(0.0, tier.z));
  } else if (type == 6.0) {
    // Rows of windows on the rim and on the hub.
    normal = normalize(mix(out_way, face, 0.6));
    float rim = band(round.z, 0.515, 0.585, 0.01);
    float hub = band(round.z, 0.33, 0.42, 0.01) + band(round.z, 0.68, 0.76, 0.01);
    float count = rim > 0.0 ? 56.0 : 14.0;
    float around = tier.y * count;
    float lit = step(0.3, hash2(vec2(floor(around), floor(kind.y * 90.0) + step(0.5, hub))));
    float melted = smoothstep(0.35, 0.9, width_of(around));
    float pane = mix(lit * smoothstep(0.12, 0.25, 0.5 - abs(fract(around) - 0.5)), 0.5, melted);
    shine = min(1.0, rim + hub) * pane;
    ink = mix(ink, mix(vec3(0.95), vec3(1.0, 0.82, 0.5), decor.y), min(1.0, shine * 2.0));
    float beacon = smoothstep(0.93, 0.97, round.z) + 1.0 - smoothstep(0.03, 0.07, round.z);
    ink = mix(ink, mix(vec3(0.95), vec3(1.0, 0.25, 0.25), decor.y), min(1.0, beacon));
    shine = max(shine, beacon * twinkle(kind.y));
  } else if (type == 7.0) {
    normal = normalize(vec3(round.x * 1.0, round.z * 2.0 - 1.0, round.y));
    shine = 0.32 + 0.7 * pow(max(dot(normal, normalize(vec3(-0.4, 0.55, -0.73))), 0.0), 14.0);
  } else {
    shine = 0.8 + 0.25 * abs(face.x + face.y);
  }
  if (dress.x > 0.0 && type > 0.0 && type < 3.5) {
    float lies = dress.x * smoothstep(0.35, 0.6, face.y + 0.5 * smoothstep(0.86, 0.95, round.z));
    ink = mix(ink, SNOW, lies);
    light = mix(light, 1.05, lies);
  }
  float shaded = light * shade(normal, 1.0);
  color = vec4(colored(ink * 0.16, ink, max(shaded, shine), depth * mix(1.0, 0.6, min(1.0, shine))), 0.0);
}
@end

@program prop prop_vs prop_fs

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
  // width / focal, height / focal, share of the horizon from the top, 1 for the northern lights
  vec4 view;
  // turn, radius of the planets, their elevation, unused
  vec4 planets;
  // Lean of the view, the same as for the world
  vec4 lean;
  // time, 1 with reduced motion, points of the screen in a radian, how deep in the void we are:
  // from 0 to 1, below zero when the world has one color
  vec4 stars;
  vec4 sky_ink;
  vec4 sky_fill;
};
in vec2 uv;
out vec4 color;

float haze(vec2 p) {
  float falloff = mix(max(0.0, p.y) * 6.0, abs(p.y) * (p.y < 0.0 ? 9.0 : 6.0), abs(stars.w));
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
  float deep = abs(stars.w);
  // The Milky Way goes across the sky of the void.
  float way = p.y - 0.42 - 0.55 * (p.x - 0.1);
  float clouds = noise(p * vec2(7.0, 9.0) + 5.0) * 0.65 + noise(p * vec2(21.0, 25.0)) * 0.35;
  float milky = exp(-way * way * 16.0) * smoothstep(0.22, 0.8, clouds);
  if (deep > 0.0) {
    light = max(light, deep * milky * 0.5);
    vec2 small = floor(p * stars.z / 5.0);
    float dust = step(0.975 - 0.05 * milky, hash2(small + 77.0)) * hash2(small.yx);
    light = max(light, deep * 0.6 * dust
      * (1.0 - smoothstep(0.15, 0.35, length(fract(p * stars.z / 5.0) - 0.5))));
  }
  float behind = light;
  light = planet(p, 0.16, 1.0, 1.0, 0.0, behind);
  // A giant with rings takes the place of the moon there.
  if (deep > 0.0) light = mix(light, planet(p, 0.12, 0.95, 1.02, 1.0, behind), deep);
  light = planet(p, 2.4, 0.55, 1.15, 1.0, light);
  light = planet(p, 4.5, 0.75, 0.9, 2.0, light);
  vec3 sky = mix(sky_fill.rgb, sky_ink.rgb, light * 0.72);
  if (stars.w > 0.0) {
    vec3 tone = mix(vec3(0.16, 0.42, 1.0), vec3(0.95, 0.22, 0.75), smoothstep(0.3, 0.65, noise(p * 2.6 + 11.0)));
    sky += tone * stars.w * (0.42 * milky + 0.16 * smoothstep(0.35, 0.8, clouds))
      * smoothstep(0.98, 1.02, length(p - vec2(0.12, planets.z * 1.02)) / (planets.y * 0.95))
      * (1.0 - 0.8 * smoothstep(0.1, 0.4, abs(light - behind)));
  }
  if (view.w > 0.0) {
    // Curtains of the northern lights hang over the horizon.
    for (int i = 0; i < 2; i++) {
      float k = float(i);
      float foot = 0.2 + 0.2 * k + 0.07 * sin(p.x * (3.0 + k) + stars.x * (1.0 - 2.0 * k) + k * 2.0)
        + 0.03 * sin(p.x * 9.0 - stars.x);
      float over = p.y - foot;
      float folds = 0.45 + 0.55 * noise(vec2(p.x * 22.0 + 3.0 * sin(stars.x + p.x * 4.0), k * 9.0));
      float curtain = smoothstep(-0.02, 0.03, over) * exp(-max(over, 0.0) * 6.5) * folds;
      vec3 tone = mix(vec3(0.16, 0.95, 0.6), vec3(0.55, 0.35, 1.0), clamp(over * 4.0 + k * 0.3, 0.0, 1.0));
      sky += tone * curtain * 0.34 * view.w * (1.0 - light);
    }
  }
  color = vec4(sky, 0.5);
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
in vec3 look;
in vec4 made;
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

@fs prop_ink_fs
@include_block noise
@include_block letters
in vec3 at;
in vec3 round;
in vec2 surface;
in vec3 tier;
flat in vec4 kind;
flat in vec4 paint;
flat in vec2 dress;
in float depth;
out vec4 color;
void main() {
  color = vec4(letters(surface, 2, depth, 0.6), 0.0, 1.0);
}
@end
@program prop_ink prop_vs prop_ink_fs

// Snow falls between the player and the world, every flake is a character.
@vs flake_vs
@glsl_options fixup_clipspace
@msl_options fixup_clipspace
@include_block world
in vec2 corner;
in vec4 seed; // place, size
out vec2 inside;
flat out vec3 look; // character, 1 for the large ones, light

void main() {
  // It flies slower than the road, or it would only blink.
  float s = eye.z * 0.3;
  float sway = sin(clock.x * 0.6911504 + seed.w * 40.0) * 0.035;
  vec3 share = fract(vec3(seed.x + sway, seed.y - clock.x * (0.07 + 0.03 * floor(seed.w * 3.0)), seed.z - s / 24.0));
  float z = 2.2 + share.z * 24.0;
  vec3 v = vec3((share.x - 0.5) * 1.3 * z / lens.x * 2.0, (share.y - 0.5) * 2.6 * z / lens.y, z);
  float size = 0.055 + 0.05 * seed.w;
  gl_Position = project(eye.xyz + v);
  // At least a point far away.
  float wide = max(size * lens.x / z, 0.012);
  gl_Position.xy += corner * vec2(wide, wide * lens.y / lens.x * 1.35) * gl_Position.w;
  gl_Position.z = 0.0;
  inside = corner * 0.5 + 0.5;
  look = vec3(wide > 0.017 ? 12.0 : 11.0, wide > 0.02 ? 1.0 : 0.0,
    (0.35 + 0.65 * seed.w) * smoothstep(0.0, 0.12, share.z) * (1.0 - 0.6 * share.z));
}
@end

@fs flake_fs
@include_block noise
@include_block letters
in vec2 inside;
flat in vec3 look;
out vec4 color;
void main() {
  float drawn = look.y > 0.5 ? sheet.y : 1.0;
  float shape = textureLod(sampler2D(glyphs_tex, smooth_smp), vec2(
    (look.x + inside.x) * drawn / (sheet.x * sheet.z),
    ((look.y > 0.5 ? pace.z : pace.y) + (1.0 - inside.y) * drawn) / pace.w), 0.0).r;
  color = vec4(vec3(0.9, 0.95, 1.0), shape * look.z);
}
@end
@program flake flake_vs flake_fs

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
