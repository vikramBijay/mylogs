"use client";

import { useEffect, useRef, useState } from "react";

// Shared GLSL ocean surface helper so the wave crest, underwater refraction rays,
// and buoyant bubble surface-pop all follow the EXACT same live wave geometry.
const WAVE_GLSL = /* glsl */ `
float sampleWaveSurface(float x, float t, float aspect) {
  float wx = x * aspect;
  float s1 = 0.5 + 0.5 * sin(wx * 2.25 + t * 1.05 + 0.4);
  float s2 = 0.5 + 0.5 * sin(wx * 4.35 - t * 1.42 + 1.9);
  float s3 = 0.5 + 0.5 * sin(wx * 8.20 + t * 2.15 + 3.1);
  float s4 = sin(wx * 14.8 - t * 2.95 + 0.8);
  float s1sq = s1 * s1;
  return 0.76
    + (s1sq * s1 - 0.28) * 0.056
    + (s2 * s2 - 0.35) * 0.032
    + (s3 * s3 - 0.35) * 0.015
    + s4 * 0.0055;
}

float sampleBackWave(float x, float t, float aspect) {
  float wx = x * aspect;
  float b1 = 0.5 + 0.5 * sin(wx * 1.85 - t * 0.78 + 2.2);
  return 0.795
    + (b1 * b1 - 0.35) * 0.044
    + sin(wx * 3.95 + t * 1.12 + 0.7) * 0.019
    + sin(wx * 7.60 - t * 1.65 + 4.1) * 0.009;
}

float sampleWaveSlope(float x, float t, float aspect) {
  float eps = 0.008;
  return (sampleWaveSurface(x + eps, t, aspect) - sampleWaveSurface(x - eps, t, aspect)) * 62.5;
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

// Optimized GLSL ES 1.00 fragment shader:
// - Branches cleanly at the waterline so sky pixels never compute underwater noise & vice-versa
// - Evaluates steep crest foam ONLY within the 1.8% meniscus band
// - Uses 3-octave FBM + single-octave detail modulation (identical soft visuals, ~4x fewer ALU ops on mobile GPUs)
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
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm3(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  const mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    value += amp * noise(p);
    p = rot * p * 2.03 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return value;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 parallax = (u_pointer - 0.5) * vec2(0.032, 0.016);
  float t = u_time;

  float xShift = uv.x + parallax.x;
  float frontY = sampleWaveSurface(xShift, t, aspect) - parallax.y * 0.6;
  float slope = sampleWaveSlope(xShift, t, aspect);

  // Darker brooding pre-storm palette
  const vec3 skyAbyss = vec3(0.008, 0.024, 0.044);
  const vec3 skyGlow = vec3(0.045, 0.145, 0.225);
  const vec3 skyBright = vec3(0.24, 0.48, 0.60);

  const vec3 deepAbyss = vec3(0.003, 0.016, 0.034);
  const vec3 deepTeal = vec3(0.007, 0.056, 0.104);
  const vec3 midTeal = vec3(0.016, 0.118, 0.188);
  const vec3 rayCyan = vec3(0.14, 0.44, 0.58);

  float cx = (uv.x - 0.50 - parallax.x * 0.4) * 2.4;
  float centerShaft = exp(-(cx * cx));

  vec2 rVec = vec2((uv.x - (0.50 + parallax.x * 0.35)) * aspect, uv.y - 1.18);
  float rayAngle = atan(rVec.y, rVec.x);
  float rayDist = length(rVec);
  float mainCone = 1.0 - smoothstep(0.0, 0.88, abs(rayAngle + 1.57));

  vec3 color;
  float diff = uv.y - frontY;

  if (diff > 0.004) {
    // ---------- ABOVE WATER ONLY (skip all underwater FBM) ----------
    float backY = sampleBackWave(xShift + 0.06, t, aspect) - parallax.y * 0.35;
    vec2 mistP = vec2(uv.x * aspect * 1.9 + t * 0.075 + parallax.x, (uv.y - 0.5) * 3.0);
    float mist = fbm3(mistP + vec2(noise(mistP * 0.9 - t * 0.05), 0.0) * 0.75);
    float mistBandDist = abs(uv.y - backY) * 5.8;
    float mistBand = exp(-(mistBandDist * mistBandDist) * 0.45);

    float rayBand = fbm3(vec2(rayAngle * 11.0 + t * 0.085, rayDist * 1.1 - t * 0.06));
    float rayFine = noise(vec2(rayAngle * 22.0 - t * 0.065, rayDist * 1.65 + t * 0.045));
    float rBase = clamp(rayBand * 0.68 + rayFine * 0.48, 0.0, 1.0);
    float sharpRays = rBase * rBase * sqrt(max(rBase, 0.0001));

    color = mix(skyAbyss, skyGlow, smoothstep(0.72, 1.0, uv.y) * 0.55 + 0.32 * mist);
    color += mix(skyGlow, skyBright, 0.35) * centerShaft * 0.24;
    color += mix(rayCyan, skyBright, 0.35) * mainCone * sharpRays * (1.0 - smoothstep(0.25, 1.25, rayDist)) * 0.42;
    color += mix(vec3(0.03, 0.11, 0.18), skyBright, 0.22) * mist * mistBand * 0.44;

    float backEdgeMask = 1.0 - smoothstep(0.0, 0.011, abs(uv.y - backY));
    float inBackWave = 1.0 - smoothstep(-0.003, 0.003, uv.y - backY);
    vec3 backWaveCol = mix(deepTeal * 1.1, skyGlow * 0.8, 0.3 + 0.28 * centerShaft);
    color = mix(color, backWaveCol, inBackWave * 0.84);
    color += vec3(0.24, 0.49, 0.62) * backEdgeMask * (0.24 + 0.26 * centerShaft);
  } else {
    // ---------- BELOW WATER ONLY (skip all sky/mist FBM) ----------
    float subDepth = clamp((frontY - uv.y) / max(frontY, 0.001), 0.0, 1.0);
    color = mix(midTeal, deepTeal, smoothstep(0.0, 0.36, subDepth));
    color = mix(color, deepAbyss, smoothstep(0.24, 0.96, subDepth));

    // Sub-surface caustic glow near the stormy lip only
    if (subDepth < 0.48) {
      float subCaustic = fbm3(vec2(xShift * aspect * 5.0 + t * 0.24, subDepth * 5.6 - t * 0.18));
      float nearSurfaceGlow = exp(-subDepth * 5.4);
      color += mix(midTeal, rayCyan, 0.38) * nearSurfaceGlow * (0.16 + 0.28 * subCaustic) * (0.35 + 0.65 * centerShaft);
    }

    // Refracted diagonal volumetric shafts underwater
    float rayRefractShift = slope * 0.68;
    float uRayBand = fbm3(vec2((rayAngle + rayRefractShift * 0.16) * 14.0 + t * 0.065, rayDist * 0.95 - t * 0.085));
    float uRayFine = noise(vec2((rayAngle - rayRefractShift * 0.09) * 28.0 - t * 0.055, rayDist * 1.45));
    float uBase = clamp(uRayBand * 0.66 + uRayFine * 0.48, 0.0, 1.0);
    float uRays = uBase * uBase * sqrt(max(uBase, 0.0001));
    color += mix(rayCyan, skyBright, 0.18) * mainCone * uRays * (1.0 - smoothstep(0.0, 1.05, subDepth)) * 0.52;

    // Cheap single-octave horizontal current drift
    float deepCurrent = noise(vec2(xShift * aspect * 2.1 - t * 0.075, subDepth * 3.4));
    color += vec3(0.01, 0.048, 0.088) * deepCurrent * (1.0 - subDepth * 0.65) * 0.32;

    // Dark trough lip shadow just beneath wave crest
    float lipShadow = exp(-(frontY - uv.y) * 52.0);
    color *= 1.0 - lipShadow * 0.48;
  }

  // ---------- MENISCUS & CREST FOAM (only evaluated near the wave lip!) ----------
  float crestDist = abs(diff);
  if (crestDist < 0.055) {
    float rimSharp = 1.0 - smoothstep(0.0, 0.006, crestDist);
    float rimGlow = exp(-crestDist * 68.0);
    float steepFoam = 0.0;
    if (crestDist < 0.014) {
      steepFoam = smoothstep(0.22, 0.65, abs(slope)) * (0.45 + 0.55 * noise(vec2(xShift * 26.0 - t * 0.9, t * 0.4)));
    }
    float specular = clamp(0.35 + slope * 1.9, 0.18, 1.0) * (0.42 + 0.58 * centerShaft);
    color += mix(vec3(0.18, 0.46, 0.60), vec3(0.68, 0.86, 0.95), steepFoam * 0.72 + 0.25) * rimSharp * (specular * 0.62 + steepFoam * 0.38);
    color += vec3(0.10, 0.34, 0.48) * rimGlow * (0.20 + 0.22 * centerShaft);
  }

  // Cinematic vignette
  vec2 vOff = (uv - vec2(0.5, 0.52)) * vec2(1.12, 1.08);
  float vig = 1.0 - smoothstep(0.26, 1.32, length(vOff));
  color *= mix(0.28, 1.0, vig);

  // Subtle OLED anti-banding micro-dither
  color = clamp(color + (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) * 0.007, 0.0, 1.0);

  gl_FragColor = vec4(color, 1.0);
}
`;

// Buoyant rising ocean bubbles coupled to the live wave surface
const BUBBLE_VERTEX_SHADER = /* glsl */ `
attribute vec2 a_seed;
attribute vec3 a_meta;
attribute float a_wobble;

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
  float size = a_meta.x * (u_isMobile > 0.5 ? 0.92 : 1.0);
  float riseSpeed = a_meta.y;
  float depth = a_meta.z;
  vec2 parallax = (u_pointer - 0.5) * vec2(0.032, 0.016);

  float progress = fract(a_seed.y + u_time * riseSpeed);

  float wobbleAmp = (0.006 + depth * 0.022) * (0.65 + 0.35 * sin(a_wobble * 1.7));
  float wobbleFreq = 1.6 + a_wobble * 0.9;
  float xRaw = a_seed.x + sin(u_time * wobbleFreq + a_wobble * 6.2831) * wobbleAmp;
  float wavePush = sin(xRaw * u_aspect * 2.1 + u_time * 0.7) * 0.008 * progress;
  float x = fract(xRaw + wavePush);

  float surfaceY = sampleWaveSurface(x + parallax.x, u_time, u_aspect) - parallax.y * 0.6;
  float y = mix(-0.04, surfaceY - 0.004, progress);

  float fadeIn = smoothstep(0.0, 0.14, progress);
  float nearTop = smoothstep(0.92, 1.0, progress);
  float bx = (x - 0.50) * 2.1;
  float beam = exp(-(bx * bx));

  v_alpha = fadeIn * (1.0 - nearTop) * (0.28 + 0.52 * depth) * (0.68 + 0.42 * beam);
  v_depth = depth;
  v_aspectWobble = sin(u_time * (wobbleFreq * 1.8) + a_wobble) * 0.08 * depth;

  gl_PointSize = size * (1.0 + nearTop * 0.28) * u_dpr;
  gl_Position = vec4((vec2(x, y) - 0.5) * 2.0, 0.0, 1.0);
}
`;

// Fast glassy bubble fragment shader (replaces pow() with direct r*r*r multiply)
const BUBBLE_FRAGMENT_SHADER = /* glsl */ `
precision mediump float;

varying float v_alpha;
varying float v_depth;
varying float v_aspectWobble;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  c.x *= 1.0 - v_aspectWobble;
  c.y *= 1.0 + v_aspectWobble;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;

  float edgeAA = 1.0 - smoothstep(0.84, 1.0, r);
  float rim = (r * r * r) * edgeAA;

  vec2 glintPos = c - vec2(-0.18, -0.20);
  float glint = exp(-dot(glintPos, glintPos) * 58.0);

  vec2 bouncePos = c - vec2(0.16, 0.19);
  float bounce = exp(-dot(bouncePos, bouncePos) * 22.0) * 0.35;

  vec3 rimColor = mix(vec3(0.45, 0.85, 0.98), vec3(0.90, 0.98, 1.0), v_depth * 0.35);
  vec3 tint = mix(vec3(0.16, 0.52, 0.72), rimColor, clamp(rim * 1.15 + bounce, 0.0, 1.0));
  tint += vec3(0.96, 0.99, 1.0) * glint * (0.65 + 0.35 * v_depth);

  float alpha = clamp(0.09 * edgeAA + rim * 0.88 + glint * 0.92 + bounce * 0.4, 0.0, 1.0) * v_alpha;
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
    const bubbleCount = isMobileViewport() ? 36 : 72;
    const rng = seededRandom(20261227);

    const seeds = new Float32Array(bubbleCount * 2);
    const metas = new Float32Array(bubbleCount * 3);
    const wobbles = new Float32Array(bubbleCount);

    for (let i = 0; i < bubbleCount; i += 1) {
      const depth = Math.pow(rng(), 1.45);
      const streamCenter =
        i % 3 === 0
          ? 0.24 + rng() * 0.14
          : i % 3 === 1
            ? 0.62 + rng() * 0.14
            : rng();

      seeds[i * 2] = streamCenter;
      seeds[i * 2 + 1] = rng();

      const size =
        depth > 0.84
          ? 16 + rng() * 14
          : depth > 0.45
            ? 7.5 + rng() * 8.0
            : 3.5 + rng() * 4.0;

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

    // Adaptive resolution scale: starts smooth & light on mobile (0.85x),
    // automatically drops once to 0.65x if a low-end phone struggles (< 36fps).
    let qualityCap = isMobileViewport() ? 0.88 : 1.25;
    let renderDpr = 1;
    let width = 1;
    let height = 1;
    let aspect = 1;

    const resize = () => {
      const mobile = isMobileViewport();
      const maxCap = mobile ? qualityCap : Math.min(qualityCap, 1.25);
      renderDpr = Math.min(window.devicePixelRatio || 1, maxCap);
      width = Math.max(1, Math.floor(window.innerWidth * renderDpr));
      height = Math.max(1, Math.floor(window.innerHeight * renderDpr));
      aspect = width / height;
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

      gl.disable(gl.BLEND);
      gl.useProgram(bgProgram);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
      gl.enableVertexAttribArray(bgLoc.pos);
      gl.vertexAttribPointer(bgLoc.pos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1f(bgLoc.time, seconds);
      gl.uniform2f(bgLoc.res, width, height);
      gl.uniform2f(bgLoc.pointer, currentPointer.x, currentPointer.y);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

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
    let elapsedMs = 4500;
    let lastFrameTime = performance.now();
    let slowFrames = 0;
    let didDowngrade = false;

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
        const rawDelta = now - lastFrameTime;
        lastFrameTime = now;
        const delta = Math.min(rawDelta, 100);
        elapsedMs += delta;

        // One-time automatic scale-down on low-end GPUs for buttery smooth motion
        if (!didDowngrade && isMobileViewport() && rawDelta < 200) {
          if (rawDelta > 28) {
            slowFrames += 1;
            if (slowFrames >= 12) {
              didDowngrade = true;
              qualityCap = 0.65;
              resize();
            }
          } else {
            slowFrames = Math.max(0, slowFrames - 1);
          }
        }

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
            "radial-gradient(ellipse 68% 42% at 50% 4%, rgba(62, 132, 168, 0.28), transparent 65%), linear-gradient(180deg, #061826 0%, #072235 22%, #020e1a 24%, #01060d 100%)",
        }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#01060d]"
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
