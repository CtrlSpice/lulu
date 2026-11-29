// GLSL for the live watercolour telescope. The same four kinds of pass as the live watercolour Lulu:
//   1. GEOMETRY  draws the 3D telescope and records, per pixel, where on the telescope that pixel is (not a colour).
//   2. PAINT     turns "where on the telescope" into how much of each ink lies there.
//   3. BLUR      spreads the paint a little (a tight blur and a wide blur), as wet paint spreads into paper.
//   4. PAPER     lets the paint bleed and feather at its edges, dry darker at the rim, settle into the paper's
//                grain, and finally turns ink amounts into colour with the measured ink tables.
// The blur and the paper are Lulu's, so both are painted on the same paper in the same way. The paper takes four inks
// here (pink, wine, teal, amber) where Lulu's takes two.

const HEAD = `#version 300 es
precision highp float;
`;

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p, int oct) { float v = 0.0, a = 0.5, n = 0.0; for (int i = 0; i < 5; i++) { if (i >= oct) break; v += a * vnoise(p); n += a; p *= 2.0; a *= 0.5; } return v / n; }
`;

export const GEOMETRY_VS = HEAD + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aData; // s, u, v, part
layout(location = 2) in float aLat;
uniform vec3 uPivot; // the point of the model that sits in the middle of the picture, and that the view turns about
uniform vec2 uSize;
uniform float uSpin, uTilt, uZoom;
out vec4 vData; out float vLat; out float vDepth; out float vHeight;
void main() {
  // spin about the vertical axis through the pivot, then tilt the view from straight above (0) to the side (90 degrees)
  vec3 p = aPos - uPivot;
  vec2 r = vec2(cos(uSpin) * p.x - sin(uSpin) * p.y, sin(uSpin) * p.x + cos(uSpin) * p.y);
  vec2 screen = uSize * 0.5 + vec2(r.x, r.y * cos(uTilt) - p.z * sin(uTilt)) * uZoom;
  float depth = r.y * sin(uTilt) + p.z * cos(uTilt); // larger = nearer to us
  gl_Position = vec4(screen.x / uSize.x * 2.0 - 1.0, 1.0 - screen.y / uSize.y * 2.0, -depth / 1500.0, 1.0);
  vData = aData; vLat = aLat; vDepth = depth; vHeight = aPos.z;
}`;

export const GEOMETRY_FS = HEAD + `
in vec4 vData; in float vLat; in float vDepth; in float vHeight;
layout(location = 0) out vec4 where0; // s, u, v, part
layout(location = 1) out vec4 where1; // lat, depth, unused, height (px)
void main() { where0 = vData; where1 = vec4(vLat, vDepth, 0.0, vHeight); }`;

/** One big triangle covering the screen. */
export const SCREEN_VS = HEAD + `
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

export const PAINT_FS = HEAD + NOISE + `
uniform sampler2D uWhere0, uWhere1;
uniform float uTime, uFlow, uLength; // uLength: the tube's length in px
uniform int uTubeInk, uAccentInk;    // the ink of the tube, and of the eyepiece and bolts: 0 pink, 1 wine, 2 teal, 3 amber
uniform vec2 uTubeTone, uAccentTone; // how much of that ink lies on top and how much underneath
out vec4 paint; // how much of each ink: r pink, g wine, b teal, a amber
vec4 inkOf(int ink, float amount) { vec4 p = vec4(0.0); p[ink] = amount; return p; }
// the paint drifts and swirls slowly in the telescope's own coordinates (px), as it does on Lulu
vec2 flowed(vec2 P) {
  vec2 swirl = vec2(fbm(P / 60.0 + vec2(0.0, uTime * 0.05), 3), fbm(P / 60.0 + vec2(31.0, -uTime * 0.04), 3)) - 0.5;
  return P + uFlow * (26.0 * swirl - vec2(uTime * 3.0, 0.0)); // the ink is carried towards the far end, 3 px a second
}
// The telescope is three separate things: 1 the tube with its cap, glass and eyepiece, 2 the mount with its bolts,
// 3 the stand. 0 is the paper.
int thing(int part) { return part == 0 ? 0 : part <= 4 ? 1 : part <= 6 ? 2 : 3; }
// 1 where this pixel is on the edge of its thing (the paper or another thing is within two pixels of it), fading to 0:
// the fine wine outline of the pixel telescope, drawn as Lulu's gill fronds are outlined
float edge(ivec2 px, int mine) {
  float e = 0.0;
  for (int i = 0; i < 12; i++) {
    ivec2 o = i < 4 ? ivec2(i < 2 ? 1 : 0, i < 2 ? 0 : 1) * (i % 2 == 0 ? 1 : -1) : i < 8 ? ivec2(i < 6 ? 1 : -1, i % 2 == 0 ? 1 : -1) : ivec2(i < 10 ? 2 : 0, i < 10 ? 0 : 2) * (i % 2 == 0 ? 1 : -1);
    ivec2 q = clamp(px + o, ivec2(0), textureSize(uWhere0, 0) - 1);
    if (thing(int(texelFetch(uWhere0, q, 0).w + 0.5)) != mine) e = max(e, i < 4 ? 1.0 : i < 8 ? 0.8 : 0.55);
  }
  return e;
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec4 w0 = texelFetch(uWhere0, px, 0), w1 = texelFetch(uWhere1, px, 0);
  float s = w0.x, u = w0.y, v = w0.z, lat = w1.x; int part = int(w0.w + 0.5);
  paint = vec4(0.0);
  if (part == 0) return;
  float under = smoothstep(0.05, -0.65, v); // 0 on the upper side, 1 underneath: the pixel telescope's lighter and darker tone
  float outline = 0.7 * edge(px, thing(part));
  if (part == 1 || part == 2) {
    // tube: one wash of its ink, lighter on top and darker underneath, with slow clouds and a few darker pools that
    // drift along it. The cap is the same wash with wine laid over it, so it is the tube's own colour gone dark.
    vec2 Pf = flowed(vec2(s * uLength, lat));
    float cloud = fbm(Pf / 34.0, 3), pool = smoothstep(0.5, 0.72, fbm(Pf / 15.0 + vec2(5.0, 0.0), 4));
    paint = inkOf(uTubeInk, mix(uTubeTone.x, uTubeTone.y, under) * (0.72 + 0.56 * cloud) * (1.0 + 0.35 * pool));
    if (part == 2) paint.g += (1.1 + 0.5 * under) * (0.8 + 0.4 * cloud);
    paint.g += outline;
  } else if (part == 3) {
    // glass: dark like Lulu's eyes, with a small shine up and to one side and reflected light low in the glass
    vec2 d = vec2(u, v);
    float dark = 2.4 * (1.0 - 0.6 * smoothstep(0.1, 0.55, -v) * smoothstep(0.95, 0.55, length(d)));
    dark *= mix(0.05, 1.0, smoothstep(0.17, 0.3, length(d - vec2(-0.33, 0.4))));
    paint = inkOf(uTubeInk, 0.5 * uTubeTone.y);
    paint.g += dark;
  } else if (part == 4) {
    // eyepiece: the small bright part
    float cloud = fbm(flowed(vec2(s * 12.0, lat)) / 14.0 + 9.0, 3);
    paint = inkOf(uAccentInk, mix(uAccentTone.x, uAccentTone.y, under) * (0.8 + 0.4 * cloud));
    paint.g += outline;
  } else if (part == 5) {
    // mount: a dark block, as dark as the cap. Wine over a little of the tube's colour, the ends and the underside a
    // little stronger than the long sides so it reads as a block
    float cloud = fbm(flowed(vec2(u, lat)) / 20.0 + 3.0, 3);
    paint = inkOf(uTubeInk, 0.5 * uTubeTone.y);
    paint.g += (1.25 + 0.4 * s) * (0.8 + 0.4 * cloud) + outline;
  } else if (part == 6) {
    paint = inkOf(uAccentInk, mix(uAccentTone.x, uAccentTone.y, smoothstep(0.3, -0.6, v))); // bolt: a small bright dot
  } else {
    paint = vec4(0.0, 0.95 + 0.35 * (0.5 - 0.5 * v), 0.0, 0.0); // stand: dark sticks like Lulu's legs, a little darker underneath
  }
}`;

export const BLUR_FS = HEAD + `
uniform sampler2D uTex; uniform ivec2 uStep; uniform int uRadius;
out vec4 o;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy), size = textureSize(uTex, 0); vec4 sum = vec4(0.0); float wsum = 0.0; float sigma = max(0.5, float(uRadius) * 0.5);
  for (int i = -24; i <= 24; i++) { if (i < -uRadius || i > uRadius) continue; float w = exp(-float(i * i) / (2.0 * sigma * sigma)); sum += w * texelFetch(uTex, clamp(px + uStep * i, ivec2(0), size - 1), 0); wsum += w; }
  o = sum / wsum;
}`;

export const PAPER_FS = HEAD + NOISE + `
uniform sampler2D uCore, uWide, uInk;
uniform vec3 uPaper; uniform vec2 uSize; uniform float uTime, uFlow;
out vec4 colour;
// one ink layer drying into the paper: it feathers outward along the fibres, dries darker at its rim, clouds, and
// settles into the paper's tooth
float dry(float core, float wide, vec2 p, float feather, float cloud, float ring, float grain, float fibre, float tooth, float shimmer) {
  float outside = max(0.0, 1.0 - core / (wide + 1e-4));
  float streak = fbm(p * vec2(0.35, 0.04) + 50.0, 3);
  float fringe = wide * (1.0 - feather + feather * (0.35 + 1.1 * streak + 0.5 * fibre)) * 1.05;
  float v = core + max(0.0, min(wide * 1.4, fringe) - core) * outside;
  v *= 1.0 - cloud + cloud * 2.0 * (0.6 * fbm(p / 60.0 + vec2(13.0 + shimmer, 0.0), 4) + 0.4 * fbm(p / 14.0 - vec2(0.0, shimmer), 3));
  v += ring * max(0.0, core - wide) * 2.5;
  return v * (1.0 + grain * (tooth - 0.5) * 2.0);
}
vec3 ink(float amount, int row) { float a = 1.0 - exp(-1.6 * max(0.0, amount)); return texelFetch(uInk, ivec2(int(a * 1024.0 + 0.5), row), 0).rgb; }
vec3 toSrgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y); // p: picture px, y down
  vec4 core = texelFetch(uCore, px, 0), wide = texelFetch(uWide, px, 0);
  float fibre = fbm(p / 3.0 + 3.0, 2), tooth = 0.35 * fbm(p / 4.0 + vec2(7.0, 0.0), 2) + 0.65 * fbm(p / 14.0 + vec2(0.0, 3.0), 3), toothFine = 0.55 * fbm(p / 3.2 + vec2(7.0, 0.0), 2) + 0.45 * fbm(p / 9.0 + vec2(0.0, 3.0), 2);
  float shimmer = uTime * 0.03 * uFlow;
  // pink, teal and amber dry as Lulu's body wash does, wine as her wine does
  float pink = dry(core.r, wide.r, p, 0.6, 0.45, 0.6, 0.15, fibre, tooth, shimmer);
  float wine = dry(core.g, wide.g, p, 0.7, 0.45, 0.5, 0.45, fibre, toothFine, shimmer * 1.3);
  float teal = dry(core.b, wide.b, p, 0.6, 0.45, 0.6, 0.15, fibre, tooth, shimmer * 0.8);
  float amber = dry(core.a, wide.a, p, 0.6, 0.45, 0.6, 0.15, fibre, tooth, shimmer * 1.1);
  vec3 light = uPaper * ink(pink, 0) * ink(wine, 1) * ink(teal, 2) * ink(amber, 3);
  colour = vec4(toSrgb(light) * (0.992 + 0.016 * hash(p * vec2(3.0, 7.0))), 1.0);
}`;
