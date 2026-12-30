/**
 * The GLSL of a Matière sky, in three passes: the sky at a small working size, a Gaussian blur
 * (horizontal, then vertical) and the composite at the canvas's size (colour grade, grain,
 * dither). Each pass compiles only what it reads, so the browser compiles three small programs.
 */

const FRAGMENT_HEADER = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColor;
`;

/** One triangle that covers the viewport, without a vertex buffer. */
export const VERTEX_SHADER = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** Oklab to linear light, in sRGB or, on a wide-gamut canvas (`uWide`), in Display P3. */
const OKLAB_TO_LINEAR = `
uniform float uWide;

vec3 srgbLinToP3(vec3 c) {
  return vec3(
    dot(c, vec3(0.8224621, 0.1775380, 0.0)),
    dot(c, vec3(0.0331941, 0.9668058, 0.0)),
    dot(c, vec3(0.0170827, 0.0723974, 0.9105199))
  );
}

vec3 oklabToLinear(vec3 c) {
  float l_ = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m_ = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s_ = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  float l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  vec3 rgb = vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
  return uWide > 0.5 ? srgbLinToP3(rgb) : rgb;
}

// Out of gamut, the chroma shrinks until the colour fits.
vec3 oklabToLinearSafe(vec3 lab) {
  vec3 c = oklabToLinear(lab);
  for (int i = 0; i < 5; i++) {
    if (min(c.r, min(c.g, c.b)) >= -0.002) break;
    lab.yz *= 0.8;
    c = oklabToLinear(lab);
  }
  return max(c, 0.0);
}
`;

/** The sky: the palette laid along x, bent by one octave of simplex noise that drifts in a loop. */
export const SKY_SHADER = `${FRAGMENT_HEADER}
${OKLAB_TO_LINEAR}
uniform float uAspect;
uniform float uPhase;
uniform float uSeed;
uniform vec3 uLab[6];
uniform int uCount;
uniform float uMotion;

vec4 permute(vec4 x) { return mod(((x * 34.0) + 10.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0)) +
    i.y + vec4(0.0, i1.y, i2.y, 1.0)) +
    i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

vec3 sky(vec2 p) {
  vec2 uv = p + 0.5;
  float a = uPhase;
  vec2 q = p * 0.9 + vec2(uSeed * 0.173, uSeed * 0.311);
  q += 0.22 * vec2(sin(q.y * 3.1 + 2.0 * a), cos(q.x * 2.3 - a));
  vec2 drift = (0.25 + 0.75 * min(uMotion, 1.5)) * 0.45 * vec2(cos(a), sin(a));
  float nz = 0.5 + 0.5 * snoise(vec3(q * 1.6 + drift, uSeed * 0.07));
  float k = uv.x * 0.95 + (nz - 0.5) * 0.9 + 0.12 * sin(a + uv.y * 2.0);
  vec3 col = uLab[0];
  float span = 0.83 / float(max(uCount - 1, 1));
  for (int i = 1; i < 6; i++) {
    if (i >= uCount) break;
    float e = 0.12 + span * float(i);
    col = mix(col, uLab[i], smoothstep(e - span, e, k));
  }
  return col;
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) / max(uAspect, 1.0);
  outColor = vec4(oklabToLinearSafe(sky(p)), 1.0);
}
`;

/** One direction of a Gaussian blur of `uSigma` texels, 30 taps a side at most. */
export const BLUR_SHADER = `${FRAGMENT_HEADER}
uniform sampler2D uTex;
uniform vec2 uDir;
uniform float uSigma;

void main() {
  int r = int(min(ceil(uSigma * 3.0), 30.0));
  float inv = 1.0 / (2.0 * uSigma * uSigma);
  vec3 acc = texture(uTex, vUv).rgb;
  float wsum = 1.0;
  for (int i = 1; i <= 30; i++) {
    if (i > r) break;
    float fi = float(i);
    float w = exp(-fi * fi * inv);
    acc += (texture(uTex, vUv + uDir * fi).rgb + texture(uTex, vUv - uDir * fi).rgb) * w;
    wsum += 2.0 * w;
  }
  outColor = vec4(acc / wsum, 1.0);
}
`;

/**
 * The blurred sky scaled to the canvas (bicubic), graded in Oklab, then in sRGB (or Display P3)
 * its grain and a dither against banding.
 */
export const COMPOSITE_SHADER = `${FRAGMENT_HEADER}
${OKLAB_TO_LINEAR}
uniform sampler2D uTex;
uniform vec2 uTexSize;
uniform vec2 uOutRes;
uniform float uAspect;
uniform float uExposure;
uniform float uContrast;
uniform float uSaturation;
uniform float uHue;
uniform float uTemp;
uniform float uTint;
uniform float uFade;
uniform float uGradMap;
uniform vec3 uRamp[6];
uniform int uRampCount;
uniform float uHalation;
uniform float uVignette;
uniform float uGrain;
uniform float uGrainSize;
uniform float uGrainSeed;

uvec3 pcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}

float hash13(vec3 p) {
  uvec3 u = pcg3d(uvec3(ivec3(floor(p + 65536.0))));
  return float(u.x) * (1.0 / 4294967295.0);
}

vec3 p3LinToSrgb(vec3 c) {
  return vec3(
    dot(c, vec3(1.2249401, -0.2249404, 0.0)),
    dot(c, vec3(-0.0420569, 1.0420571, 0.0)),
    dot(c, vec3(-0.0196376, -0.0786361, 1.0982735))
  );
}

float cbrtf(float x) { return sign(x) * pow(abs(x), 1.0 / 3.0); }

vec3 linearToOklab(vec3 c) {
  if (uWide > 0.5) c = p3LinToSrgb(c);
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
  l = cbrtf(l);
  m = cbrtf(m);
  s = cbrtf(s);
  return vec3(
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  );
}

vec3 linearToSrgb(vec3 c) {
  c = max(c, 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec4 cubic(float v) {
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x;
  float y = s.y - 4.0 * s.x;
  float z = s.z - 4.0 * s.y + 6.0 * s.x;
  float w = 6.0 - x - y - z;
  return vec4(x, y, z, w) * (1.0 / 6.0);
}

// Bicubic through four bilinear taps.
vec3 bicubic(vec2 uv) {
  vec2 inv = 1.0 / uTexSize;
  vec2 tc = uv * uTexSize - 0.5;
  vec2 f = fract(tc);
  tc -= f;
  vec4 xc = cubic(f.x), yc = cubic(f.y);
  vec4 c = tc.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = (c + vec4(xc.yw, yc.yw) / s) * inv.xxyy;
  vec3 s0 = texture(uTex, o.xz).rgb, s1 = texture(uTex, o.yz).rgb;
  vec3 s2 = texture(uTex, o.xw).rgb, s3 = texture(uTex, o.yw).rgb;
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
}

// The palette from its darkest colour to its lightest, for the gradient map.
vec3 ramp(float t) {
  float x = clamp(t, 0.0, 1.0) * float(uRampCount - 1);
  int i = int(floor(x));
  vec3 a = uRamp[0], b = uRamp[0];
  for (int k = 0; k < 6; k++) {
    if (k == i) a = uRamp[k];
    if (k == min(i + 1, uRampCount - 1)) b = uRamp[k];
  }
  float f = smoothstep(0.0, 1.0, fract(x));
  if (i >= uRampCount - 1) f = 0.0;
  return mix(a, b, f);
}

// Rolls off the highlights above 0.82.
float shoulder(float x) {
  const float k = 0.82;
  return x < k ? x : k + (1.0 - k) * tanh((x - k) / (1.0 - k));
}

vec3 grade(vec3 c, vec2 q) {
  c *= exp2(uExposure);
  vec3 lab = linearToOklab(max(c, 0.0));
  float pivot = 0.58;
  float x = lab.x - pivot;
  lab.x = pivot + x * uContrast / (1.0 + abs(x) * max(uContrast - 1.0, 0.0) * 0.9);
  if (uGradMap > 0.0) {
    float t = clamp((lab.x - 0.12) / 0.8, 0.0, 1.0);
    lab = mix(lab, ramp(t), uGradMap);
  }
  lab.z += uTemp * 0.045;
  lab.y += uTint * 0.03 + uTemp * 0.008;
  lab.x = mix(lab.x, 0.2 + lab.x * 0.74, uFade);
  float C = length(lab.yz) * uSaturation;
  float h = atan(lab.z, lab.y) + uHue;
  lab.yz = C * vec2(cos(h), sin(h));
  c = oklabToLinearSafe(lab);
  if (uHalation > 0.0) {
    float hl = smoothstep(0.6, 1.0, lab.x);
    c += uHalation * hl * vec3(0.30, 0.12, 0.04);
  }
  c = max(c, 0.0);
  c = vec3(shoulder(c.r), shoulder(c.g), shoulder(c.b));
  if (uVignette > 0.0) {
    float v = smoothstep(0.85, 0.15, length(q) * 1.2);
    c *= mix(1.0, v, uVignette);
  }
  return c;
}

float valueNoise(vec2 p, float seed) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash13(vec3(i, seed));
  float b = hash13(vec3(i + vec2(1.0, 0.0), seed));
  float c = hash13(vec3(i + vec2(0.0, 1.0), seed));
  float d = hash13(vec3(i + vec2(1.0, 1.0), seed));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0) / max(uAspect, 1.0);
  vec3 s = linearToSrgb(grade(bicubic(vUv), q));
  if (uGrain > 0.0) {
    float cell = max(uGrainSize * uOutRes.y / 1080.0, 0.6);
    vec2 gp = gl_FragCoord.xy / cell;
    float g = 0.62 * valueNoise(gp, uGrainSeed) + 0.38 * valueNoise(gp * 1.93 + 31.7, uGrainSeed + 7.0);
    g = (g - 0.5) * 2.0;
    float ls = dot(s, vec3(0.2126, 0.7152, 0.0722));
    float mid = mix(1.0, 4.0 * ls * (1.0 - ls), 0.55);
    s += g * uGrain * 0.16 * mid;
  }
  float n1 = hash13(vec3(gl_FragCoord.xy, 91.0 + uGrainSeed));
  float n2 = hash13(vec3(gl_FragCoord.xy, 17.0 + uGrainSeed));
  s += (n1 + n2 - 1.0) / 255.0;
  outColor = vec4(clamp(s, 0.0, 1.0), 1.0);
}
`;
