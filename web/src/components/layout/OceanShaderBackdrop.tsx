"use client";

import { useEffect, useRef, useState } from "react";

// Shared GLSL ocean surface helper so the wave crest, underwater refraction rays,
// and buoyant bubble surface-pop all follow the EXACT same live wave geometry.
const WAVE_GLSL = /* glsl */ `
float waveLayer(float x, float t, float freq, float speed, float phase) {
  return sin(x * freq + t * speed + phase);
}

// Primary rolling pre-storm ocean surface height in normalized [0..1] screen Y coordinates
float sampleWaveSurface(float x, float t, float aspect) {
  float wx = x * aspect;
  float h = 0.0;
  // Sharper peaked trochoidal storm swells + faster counter-chop harmonics
  float s1 = 0.5 + 0.5 * waveLayer(wx, t, 2.25, 1.05, 0.4);
  float s2 = 0.5 + 0.5 * waveLayer(wx, t, 4.35, -1.42, 1.9);
  float s3 = 0.5 + 0.5 * waveLayer(wx, t, 8.20, 2.15, 3.1);
  float s4 = waveLayer(wx, t, 14.8, -2.95, 0.8);
  h += (s1 * s1 * s1 - 0.28) * 0.056;
  h += (s2 * s2 - 0.35) * 0.032;
  h += (s3 * s3 - 0.35) * 0.015;
  h += s4 * 0.0055;
  return 0.76 + h;
}

// Secondary brooding distant storm swell behind the primary crest
float sampleBackWave(float x, float t, float aspect) {
  float wx = x * aspect;
  float h = 0.0;
  float b1 = 0.5 + 0.5 * waveLayer(wx, t, 1.85, -0.78, 2.2);
  h += (b1 * b1 - 0.35) * 0.044;
  h += waveLayer(wx, t, 3.95, 1.12, 0.7) * 0.019;
  h += waveLayer(wx, t, 7.60, -1.65, 4.1) * 0.009;
  return 0.795 + h;
}

// Slope approximation (central difference) for specular crest lighting
float sampleWaveSlope(float x, float t, float aspect) {
  float eps = 0.008;
  return (sampleWaveSurface(x + eps, t, aspect) - sampleWaveSurface(x - eps, t, aspect)) / (2.0 * eps);
}
`;

const BG_VERTEX_SHADER = /* glsl */ `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const BG_FRAGMENT_SHADER = /* glsl */ `
precision mediump float;

varying vec2 v_uv;

uniform float u_time;
uniform vec2 u_resolution;
uniform vec2 u_pointer;

${WAVE_GLSL}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    value += amp * noise(p);
    p = rot * p * 2.02 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return value;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 parallax = (u_pointer - 0.5) * vec2(0.032, 0.016);
  float t = u_time;

  // Live wave heights at this column (with gentle horizontal parallax)
  float xShift = uv.x + parallax.x;
  float frontY = sampleWaveSurface(xShift, t, aspect) - parallax.y * 0.6;
  float backY = sampleBackWave(xShift + 0.06, t, aspect) - parallax.y * 0.35;
  float slope = sampleWaveSlope(xShift, t, aspect);

  // Darker brooding pre-storm palette so foreground UI & photos stay crisp and effortless to read
  vec3 skyAbyss = vec3(0.008, 0.024, 0.044);
  vec3 skyGlow = vec3(0.045, 0.145, 0.225);
  vec3 skyBright = vec3(0.24, 0.48, 0.60);

  vec3 deepAbyss = vec3(0.003, 0.016, 0.034);
  vec3 deepTeal = vec3(0.007, 0.056, 0.104);
  vec3 midTeal = vec3(0.016, 0.118, 0.188);
  vec3 rayCyan = vec3(0.14, 0.44, 0.58);

  // Volumetric storm-filtered light shafts originating overhead
  vec2 rayOrigin = vec2(0.50 + parallax.x * 0.35, 1.18);
  vec2 rVec = uv - rayOrigin;
  rVec.x *= aspect;
  float rayAngle = atan(rVec.y, rVec.x);
  float rayDist = length(rVec);

  float mainCone = 1.0 - smoothstep(0.0, 0.88, abs(rayAngle + 1.57));
  float rayBandA = fbm(vec2(rayAngle * 11.0 + t * 0.085, rayDist * 1.1 - t * 0.06));
  float rayBandB = fbm(vec2(rayAngle * 22.0 - t * 0.065, rayDist * 1.65 + t * 0.045));
  float sharpRays = pow(clamp(rayBandA * 0.65 + rayBandB * 0.55, 0.0001, 1.0), 2.35);

  // Faster brooding storm clouds & sea spray vapor above waterline
  vec2 mistP = vec2(uv.x * aspect * 1.9 + t * 0.075 + parallax.x, (uv.y - 0.5) * 3.0);
  float mist = fbm(mistP + vec2(fbm(mistP * 0.9 - t * 0.05), 0.0) * 1.05);
  float mistBand = exp(-pow(max(abs(uv.y - backY) * 5.8, 0.0001), 1.35));

  // ---------- ABOVE WATER (BREWING STORM SKY / SPRAY) ----------
  vec3 skyCol = mix(skyAbyss, skyGlow, smoothstep(0.72, 1.0, uv.y) * 0.55 + 0.32 * mist);
  float centerShaft = exp(-(((uv.x - 0.50 - parallax.x * 0.4) * 2.4) * ((uv.x - 0.50 - parallax.x * 0.4) * 2.4)));
  skyCol += mix(skyGlow, skyBright, 0.35) * centerShaft * 0.24;
  skyCol += mix(rayCyan, skyBright, 0.35) * mainCone * sharpRays * (1.0 - smoothstep(0.25, 1.25, rayDist)) * 0.42;
  skyCol += mix(vec3(0.03, 0.11, 0.18), skyBright, 0.22) * mist * mistBand * 0.44;

  // Back storm wave silhouette & muted cold rim
  float backEdgeMask = 1.0 - smoothstep(0.0, 0.011, abs(uv.y - backY));
  float inBackWave = 1.0 - smoothstep(-0.003, 0.003, uv.y - backY);
  vec3 backWaveCol = mix(deepTeal * 1.1, skyGlow * 0.8, 0.3 + 0.28 * centerShaft);
  skyCol = mix(skyCol, backWaveCol, inBackWave * 0.84);
  skyCol += vec3(0.24, 0.49, 0.62) * backEdgeMask * (0.24 + 0.26 * centerShaft);

  // ---------- BELOW WATER (DARK ABYSS + RESTRAINED GOD-RAYS) ----------
  float subDepth = clamp((frontY - uv.y) / max(frontY, 0.001), 0.0, 1.0);
  vec3 waterCol = mix(midTeal, deepTeal, smoothstep(0.0, 0.36, subDepth));
  waterCol = mix(waterCol, deepAbyss, smoothstep(0.24, 0.96, subDepth));

  // Sub-surface turbulent caustic shimmer under the stormy lip
  float subCaustic = fbm(vec2(xShift * aspect * 5.2 + t * 0.24, subDepth * 5.8 - t * 0.18));
  float nearSurfaceGlow = exp(-subDepth * 5.4);
  waterCol += mix(midTeal, rayCyan, 0.38) * nearSurfaceGlow * (0.16 + 0.28 * subCaustic) * (0.35 + 0.65 * centerShaft);

  // Subtle storm-filtered diagonal volumetric shafts underwater
  float underwaterRayMask = 1.0 - smoothstep(0.0, 1.05, subDepth);
  float rayRefractShift = slope * 0.68;
  float uRayBand = fbm(vec2((rayAngle + rayRefractShift * 0.16) * 14.0 + t * 0.065, rayDist * 0.95 - t * 0.085));
  float uRayFine = fbm(vec2((rayAngle - rayRefractShift * 0.09) * 28.0 - t * 0.055, rayDist * 1.45));
  float uRays = pow(clamp(uRayBand * 0.62 + uRayFine * 0.58, 0.0001, 1.0), 2.55);
  waterCol += mix(rayCyan, skyBright, 0.18) * mainCone * uRays * underwaterRayMask * 0.52;

  // Deep brooding horizontal storm swell drift
  float deepCurrent = fbm(vec2(xShift * aspect * 2.1 - t * 0.075, subDepth * 3.4));
  waterCol += vec3(0.01, 0.048, 0.088) * deepCurrent * (1.0 - subDepth * 0.65) * 0.32;

  // ---------- COMPOSITE AT EXACT WAVE SURFACE ----------
  float belowFront = 1.0 - smoothstep(-0.0035, 0.0035, uv.y - frontY);
  vec3 color = mix(skyCol, waterCol, belowFront);

  // Dramatic choppy front-wave meniscus + crest foam hiss on steep slopes
  float crestDist = abs(uv.y - frontY);
  float rimSharp = 1.0 - smoothstep(0.0, 0.006, crestDist);
  float rimGlow = exp(-crestDist * 68.0);
  float lipShadow = exp(-pow(max((frontY - uv.y) * 52.0, 0.0001), 1.2)) * step(uv.y, frontY + 0.001);
  float steepFoam = smoothstep(0.22, 0.65, abs(slope)) * (0.45 + 0.55 * fbm(vec2(xShift * 26.0 - t * 0.9, t * 0.4)));
  float specular = clamp(0.35 + slope * 1.9, 0.18, 1.0) * (0.42 + 0.58 * centerShaft);

  color *= 1.0 - lipShadow * 0.48;
  color += mix(vec3(0.18, 0.46, 0.60), vec3(0.68, 0.86, 0.95), steepFoam * 0.72 + 0.25) * rimSharp * (specular * 0.62 + steepFoam * 0.38);
  color += vec3(0.10, 0.34, 0.48) * rimGlow * (0.20 + 0.22 * centerShaft);

  // Deeper cinematic vignette
  float vig = 1.0 - smoothstep(0.26, 1.32, length((uv - vec2(0.5, 0.52)) * vec2(1.12, 1.08)));
  color *= mix(0.28, 1.0, vig);

  // OLED anti-banding micro-dither
  float dither = (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) * 0.007;
  color = clamp(color + dither, 0.0, 1.0);

  gl_FragColor = vec4(color, 1.0);
}
`;

// Realistic buoyant rising ocean bubbles coupled to the live wave surface!
// Zero falling particles: every bubble rises upward with radius-dependent terminal velocity,
// sinusoidal path-instability wobble, horizontal wave drift, and smooth surface pop at frontY.
const BUBBLE_VERTEX_SHADER = /* glsl */ `
attribute vec2 a_seed;      // x: spawn x [0..1], y: initial phase offset [0..1]
attribute vec3 a_meta;      // x: radius px, y: buoyancy speed, z: depth [0..1]
attribute float a_wobble;   // wobble frequency / seed phase

uniform float u_time;
uniform float u_dpr;
uniform float u_aspect;
uniform vec2 u_pointer;
uniform float u_isMobile;

varying float v_alpha;
varying float v_depth;
varying float v_aspectWobble;

${WAVE_GLSL}

void main() {
  float size = a_meta.x * (u_isMobile > 0.5 ? 0.88 : 1.0);
  float riseSpeed = a_meta.y;
  float depth = a_meta.z;
  vec2 parallax = (u_pointer - 0.5) * vec2(0.032, 0.016);

  // Continuous cycle from ocean floor (-0.04) up to surface wave crest
  float progress = fract(a_seed.y + u_time * riseSpeed);

  // Lateral hydrodynamic zig-zag wobble (larger bubbles oscillate more visibly)
  float wobbleAmp = (0.006 + depth * 0.022) * (0.65 + 0.35 * sin(a_wobble * 1.7));
  float wobbleFreq = 1.6 + a_wobble * 0.9;
  float xRaw = a_seed.x + sin(u_time * wobbleFreq + a_wobble * 6.2831) * wobbleAmp;
  // Subtle horizontal current coupling near the surface
  float wavePush = sin(xRaw * u_aspect * 2.1 + u_time * 0.7) * 0.008 * progress;
  float x = fract(xRaw + wavePush);

  // Sample exact live wave surface at bubble's X so it NEVER floats above water into the sky
  float surfaceY = sampleWaveSurface(x + parallax.x, u_time, u_aspect) - parallax.y * 0.6;
  float floorY = -0.04;
  float y = mix(floorY, surfaceY - 0.004, progress);

  // Smooth fade-in from the deep and gentle pop/expand right as it touches the wave crest
  float fadeIn = smoothstep(0.0, 0.14, progress);
  float nearTop = smoothstep(0.92, 1.0, progress);
  float popFade = 1.0 - nearTop;
  float popExpand = 1.0 + nearTop * 0.28;

  // Concentrate crispness slightly stronger under the sunbeam shafts
  float beam = exp(-(((x - 0.50) * 2.1) * ((x - 0.50) * 2.1)));
  v_alpha = fadeIn * popFade * (0.28 + 0.52 * depth) * (0.68 + 0.42 * beam);
  v_depth = depth;
  // Slight elliptical wobble distortion as rising bubbles deform underwater
  v_aspectWobble = sin(u_time * (wobbleFreq * 1.8) + a_wobble) * 0.08 * depth;

  vec2 clip = (vec2(x, y) - 0.5) * 2.0;
  gl_PointSize = size * popExpand * u_dpr;
  gl_Position = vec4(clip, 0.0, 1.0);
}
`;

// Glassy refractive underwater air bubble fragment shader:
// hollow translucent interior, crisp Fresnel cyan rim, top sun specular glint, lower caustic bounce.
const BUBBLE_FRAGMENT_SHADER = /* glsl */ `
precision mediump float;

varying float v_alpha;
varying float v_depth;
varying float v_aspectWobble;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  // Subtle physical squash-and-stretch on rising bubbles
  c.x *= 1.0 - v_aspectWobble;
  c.y *= 1.0 + v_aspectWobble;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;

  // Crisp outer edge anti-alias
  float edgeAA = 1.0 - smoothstep(0.84, 1.0, r);

  // Hollow glassy center with strong Fresnel rim reflection
  float fresnel = pow(clamp(r, 0.0001, 1.0), 3.1);
  float rim = fresnel * edgeAA;
  float thinBody = 0.09 * edgeAA;

  // Sharp overhead sunlight specular glint (upper-left / upper-right bounce)
  vec2 glintPos = c - vec2(-0.18, -0.20);
  float glint = exp(-dot(glintPos, glintPos) * 58.0);

  // Subtle lower-right caustic bounce inside bubble wall
  vec2 bouncePos = c - vec2(0.16, 0.19);
  float bounce = exp(-dot(bouncePos, bouncePos) * 22.0) * 0.35;

  vec3 rimColor = mix(vec3(0.45, 0.85, 0.98), vec3(0.90, 0.98, 1.0), v_depth * 0.35);
  vec3 tint = mix(vec3(0.16, 0.52, 0.72), rimColor, clamp(rim * 1.15 + bounce, 0.0, 1.0));
  tint += vec3(0.96, 0.99, 1.0) * glint * (0.65 + 0.35 * v_depth);

  // Keep tiny distant bubbles delicately readable
  float alpha = clamp(thinBody + rim * 0.88 + glint * 0.92 + bounce * 0.4, 0.0, 1.0) * v_alpha;
  gl_FragColor = vec4(tint, alpha);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) {
    return null;
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(
  gl: WebGLRenderingContext,
  vsSource: string,
  fsSource: string
): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function OceanShaderBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });

    if (!gl) {
      setFallback(true);
      return;
    }

    const bgProgram = createProgram(gl, BG_VERTEX_SHADER, BG_FRAGMENT_SHADER);
    const bubbleProgram = createProgram(
      gl,
      BUBBLE_VERTEX_SHADER,
      BUBBLE_FRAGMENT_SHADER
    );
    if (!bgProgram || !bubbleProgram) {
      if (bgProgram) gl.deleteProgram(bgProgram);
      if (bubbleProgram) gl.deleteProgram(bubbleProgram);
      setFallback(true);
      return;
    }

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const isMobileViewport = () => window.innerWidth < 768;
    const bubbleCount = isMobileViewport() ? 42 : 76;
    const rng = seededRandom(20261227);

    const seeds = new Float32Array(bubbleCount * 2);
    const metas = new Float32Array(bubbleCount * 3);
    const wobbles = new Float32Array(bubbleCount);

    for (let i = 0; i < bubbleCount; i += 1) {
      const depth = Math.pow(rng(), 1.45);
      // Slight natural clustering into rising streams like real deep-ocean bubbles
      const streamCenter =
        i % 3 === 0
          ? 0.24 + rng() * 0.14
          : i % 3 === 1
            ? 0.62 + rng() * 0.14
            : rng();

      seeds[i * 2] = streamCenter;
      seeds[i * 2 + 1] = rng();

      // Physical bubble size distribution: mostly fine glassy bubbles, few hero orbs
      const size =
        depth > 0.84
          ? 16 + rng() * 14 // hero foreground glass bubbles
          : depth > 0.45
            ? 7.5 + rng() * 8.0 // mid-water crisp bubbles
            : 3.5 + rng() * 4.0; // fine deep micro-bubbles

      // Buoyant terminal velocity scales physically with bubble size (bigger rises faster)
      const normRadius = size / 30;
      const riseSpeed = 0.022 + Math.pow(normRadius, 0.72) * 0.075 + rng() * 0.012;

      metas[i * 3] = size;
      metas[i * 3 + 1] = riseSpeed;
      metas[i * 3 + 2] = depth;
      wobbles[i] = rng() * 3.0 + 0.5;
    }

    const seedBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);

    const metaBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, metaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, metas, gl.STATIC_DRAW);

    const wobbleBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, wobbleBuf);
    gl.bufferData(gl.ARRAY_BUFFER, wobbles, gl.STATIC_DRAW);

    const bgLoc = {
      pos: gl.getAttribLocation(bgProgram, "a_position"),
      time: gl.getUniformLocation(bgProgram, "u_time"),
      res: gl.getUniformLocation(bgProgram, "u_resolution"),
      pointer: gl.getUniformLocation(bgProgram, "u_pointer"),
    };

    const bLoc = {
      seed: gl.getAttribLocation(bubbleProgram, "a_seed"),
      meta: gl.getAttribLocation(bubbleProgram, "a_meta"),
      wobble: gl.getAttribLocation(bubbleProgram, "a_wobble"),
      time: gl.getUniformLocation(bubbleProgram, "u_time"),
      dpr: gl.getUniformLocation(bubbleProgram, "u_dpr"),
      aspect: gl.getUniformLocation(bubbleProgram, "u_aspect"),
      pointer: gl.getUniformLocation(bubbleProgram, "u_pointer"),
      isMobile: gl.getUniformLocation(bubbleProgram, "u_isMobile"),
    };

    let renderDpr = 1;
    let width = 1;
    let height = 1;

    const resize = () => {
      const mobile = isMobileViewport();
      renderDpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.15 : 1.5);
      width = Math.max(1, Math.floor(window.innerWidth * renderDpr));
      height = Math.max(1, Math.floor(window.innerHeight * renderDpr));
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      gl.viewport(0, 0, width, height);
    };

    const targetPointer = { x: 0.5, y: 0.5 };
    const currentPointer = { x: 0.5, y: 0.5 };

    const onPointerMove = (event: PointerEvent) => {
      if (window.innerWidth <= 0 || window.innerHeight <= 0) {
        return;
      }
      targetPointer.x = event.clientX / window.innerWidth;
      targetPointer.y = 1.0 - event.clientY / window.innerHeight;
    };

    const renderScene = (seconds: number) => {
      currentPointer.x += (targetPointer.x - currentPointer.x) * 0.04;
      currentPointer.y += (targetPointer.y - currentPointer.y) * 0.04;
      const aspect = width / Math.max(height, 1);

      // Pass 1: Ocean sky mist + rolling double wave surface + refracted underwater god-rays
      gl.disable(gl.BLEND);
      gl.useProgram(bgProgram);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
      gl.enableVertexAttribArray(bgLoc.pos);
      gl.vertexAttribPointer(bgLoc.pos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1f(bgLoc.time, seconds);
      gl.uniform2f(bgLoc.res, width, height);
      gl.uniform2f(bgLoc.pointer, currentPointer.x, currentPointer.y);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // Pass 2: Standard alpha blending so glassy bubbles hold dark hollow centers + crisp bright rims
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(bubbleProgram);

      gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf);
      gl.enableVertexAttribArray(bLoc.seed);
      gl.vertexAttribPointer(bLoc.seed, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, metaBuf);
      gl.enableVertexAttribArray(bLoc.meta);
      gl.vertexAttribPointer(bLoc.meta, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, wobbleBuf);
      gl.enableVertexAttribArray(bLoc.wobble);
      gl.vertexAttribPointer(bLoc.wobble, 1, gl.FLOAT, false, 0, 0);

      gl.uniform1f(bLoc.time, seconds);
      gl.uniform1f(bLoc.dpr, renderDpr);
      gl.uniform1f(bLoc.aspect, aspect);
      gl.uniform2f(bLoc.pointer, currentPointer.x, currentPointer.y);
      gl.uniform1f(bLoc.isMobile, isMobileViewport() ? 1.0 : 0.0);
      gl.drawArrays(gl.POINTS, 0, bubbleCount);
    };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let rafId = 0;
    let running = false;
    let elapsedMs = 0;
    let lastFrameTime = performance.now();

    const startLoop = () => {
      if (running || reducedMotion.matches || document.visibilityState === "hidden") {
        return;
      }
      running = true;
      lastFrameTime = performance.now();

      const frame = (now: number) => {
        if (!running) {
          return;
        }
        const delta = Math.min(now - lastFrameTime, 100);
        lastFrameTime = now;
        elapsedMs += delta;
        renderScene(elapsedMs * 0.001);
        rafId = window.requestAnimationFrame(frame);
      };

      rafId = window.requestAnimationFrame(frame);
    };

    const stopLoop = () => {
      running = false;
      window.cancelAnimationFrame(rafId);
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        stopLoop();
      } else if (reducedMotion.matches) {
        renderScene(8.2);
      } else {
        startLoop();
      }
    };

    const onMotionChange = () => {
      stopLoop();
      if (reducedMotion.matches) {
        renderScene(8.2);
      } else {
        startLoop();
      }
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      stopLoop();
      setFallback(true);
    };

    resize();
    if (reducedMotion.matches) {
      renderScene(8.2);
    } else {
      elapsedMs = 4500;
      renderScene(elapsedMs * 0.001);
      startLoop();
    }

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    reducedMotion.addEventListener("change", onMotionChange);
    canvas.addEventListener("webglcontextlost", onContextLost);

    return () => {
      stopLoop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      reducedMotion.removeEventListener("change", onMotionChange);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      gl.deleteBuffer(quadBuffer);
      gl.deleteBuffer(seedBuf);
      gl.deleteBuffer(metaBuf);
      gl.deleteBuffer(wobbleBuf);
      gl.deleteProgram(bgProgram);
      gl.deleteProgram(bubbleProgram);
    };
  }, []);

  if (fallback) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background:
            "radial-gradient(ellipse 68% 42% at 50% 4%, rgba(92, 192, 232, 0.34), transparent 65%), linear-gradient(180deg, #0b2b44 0%, #0d3a58 44%, #021626 46%, #010a14 100%)",
        }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#010a14]"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(1, 5, 11, 0.32) 0%, rgba(1, 6, 13, 0.22) 48%, rgba(1, 5, 11, 0.54) 100%)",
        }}
      />
    </div>
  );
}
