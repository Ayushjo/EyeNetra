"use client";

import { useEffect, useRef } from "react";
import { useVoiceStore, voiceLevels, type VoicePhase } from "@/store/voiceStore";

/**
 * The assistant's presence: a single glass sphere with a slow inner nebula
 * and a nucleus that swells while it speaks — one restrained object, one
 * accent colour family.
 *
 *   off        dim slate, slow breathing
 *   connecting soft indigo, quickening
 *   listening  indigo, gentle swirl
 *   user       brighter indigo; the thin outline swells with the customer's voice
 *   thinking   violet, fast inner swirl
 *   speaking   luminous indigo; the whole sphere swells and settles with the bot's voice
 *
 * Who is talking is split cleanly: the SPHERE moves only for the assistant,
 * the thin OUTLINE around it only for the customer (mic, or typing in text mode).
 *
 * Levels come from voiceLevels (Web Audio RMS), read every animation frame
 * so the orb follows syllables without any React re-render.
 * Per-frame cost note: two 5-octave fbm calls + a 3-iteration ripple loop
 * per pixel — bounded, fine on integrated GPUs.
 */

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = aPos; gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uLevel;   // active audio level 0..1
uniform float uSwirl;   // inner flow speed
uniform float uRing;       // outline visibility (session live)
uniform float uRingLevel;  // customer's voice 0..1: the outline expands with it
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColRim;
uniform float uDim;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
                 mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                 mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = vUv;
  float r = length(uv);
  float ang = atan(uv.y, uv.x);
  float t = uTime;

  // Radius: breathing, and the assistant's voice swells the whole sphere
  // (syllable by syllable), with a little organic wobble.
  float breathe = 0.015 * sin(t * 1.6);
  float wob = (noise(vec3(cos(ang) * 1.6, sin(ang) * 1.6, t * 1.4)) - 0.5) * (0.03 + 0.06 * uLevel);
  float R = 0.50 + breathe + 0.13 * uLevel + wob;

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // Soft outer glow.
  float g = exp(-max(r - R, 0.0) * (9.0 - 4.0 * uLevel)) * (0.30 + 0.60 * uLevel);
  col += uColRim * g;
  alpha = max(alpha, g * 0.85);

  if (r < R) {
    float z = sqrt(max(R * R - r * r, 0.0));
    vec3 p = vec3(uv, z) / R;
    // Rotate slowly so the nebula drifts across the surface.
    float c = cos(t * 0.25 * uSwirl), s = sin(t * 0.25 * uSwirl);
    p.xz = mat2(c, -s, s, c) * p.xz;
    vec3 q = p * 1.7;
    float warp = fbm(q + vec3(0.0, t * 0.35 * uSwirl, 0.0));
    float n = fbm(q + 2.2 * vec3(warp, warp * 0.7, -warp) + vec3(t * 0.12 * uSwirl));
    vec3 body = mix(uColA, uColB, smoothstep(0.25, 0.8, n));
    // Bright filaments.
    float fil = smoothstep(0.62, 0.72, n) * (0.6 + 0.8 * uLevel);
    body += uColRim * fil;
    float fres = pow(1.0 - z / R, 2.2);
    // Glass: dark core shading, bright rim, a specular highlight.
    float shade = 0.55 + 0.45 * (z / R);
    vec2 hl = uv - vec2(-0.18, 0.22) * R;
    float spec = exp(-dot(hl, hl) / (0.016 * R)) * 0.5;
    vec3 scol = body * shade + uColRim * fres * 1.2 + vec3(spec);
    // Nucleus: the voice swells it — the object is what talks.
    float core = exp(-(r * r) / (0.004 + 0.018 * uLevel));
    scol += uColRim * core * (0.25 + 1.1 * uLevel);
    float edge = smoothstep(R, R - 0.012, r);
    col = mix(col, scol, edge);
    alpha = max(alpha, edge);
  }

  // Thin outline: still while nobody talks, it expands and contracts with
  // the customer's voice (clear of the sphere even at its largest).
  if (uRing > 0.001) {
    float rr = 0.72 + 0.16 * uRingLevel;
    float line = exp(-pow((r - rr) * 95.0, 2.0)) * uRing * (0.40 + 0.60 * uRingLevel);
    col += uColRim * line;
    alpha = max(alpha, line);
  }

  col *= uDim;
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

type Look = { a: number[]; b: number[]; rim: number[]; swirl: number; dim: number };

const LOOKS: Record<VoicePhase, Look> = {
  off:        { a: [0.09, 0.09, 0.12], b: [0.20, 0.20, 0.26], rim: [0.55, 0.58, 0.70], swirl: 0.5, dim: 0.9 },
  connecting: { a: [0.10, 0.12, 0.26], b: [0.35, 0.40, 0.72], rim: [0.58, 0.65, 1.00], swirl: 1.6, dim: 0.95 },
  listening:  { a: [0.05, 0.08, 0.26], b: [0.22, 0.30, 0.78], rim: [0.48, 0.58, 1.00], swirl: 0.8, dim: 1.0 },
  user:       { a: [0.08, 0.14, 0.32], b: [0.30, 0.44, 0.88], rim: [0.60, 0.72, 1.00], swirl: 1.1, dim: 1.1 },
  thinking:   { a: [0.13, 0.07, 0.30], b: [0.42, 0.28, 0.82], rim: [0.68, 0.55, 1.00], swirl: 3.2, dim: 1.05 },
  speaking:   { a: [0.10, 0.14, 0.34], b: [0.36, 0.48, 0.98], rim: [0.75, 0.82, 1.00], swirl: 1.4, dim: 1.15 },
  error:      { a: [0.26, 0.05, 0.07], b: [0.60, 0.16, 0.18], rim: [0.95, 0.50, 0.50], swirl: 0.6, dim: 0.9 },
};

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s) ?? "shader compile failed");
  }
  return s;
}

/** Size: pass `size` (px) or size it with className (e.g. responsive w-/h-). */
export function VoiceOrb({
  size,
  className = "",
  look,
}: {
  size?: number;
  className?: string;
  /** Colours of another phase, whatever the assistant is doing (the start screen: awake, not dimmed). */
  look?: VoicePhase;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lookRef = useRef(look);
  lookRef.current = look;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: true });
    if (!gl) return;
    let prog: WebGLProgram;
    try {
      prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link failed");
    } catch (e) {
      console.warn("[EyeNetra:orb] shader unavailable", e);
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const uTime = u("uTime"), uLevel = u("uLevel"), uSwirl = u("uSwirl");
    const uRing = u("uRing"), uRingLevel = u("uRingLevel");
    const uColA = u("uColA"), uColB = u("uColB"), uColRim = u("uColRim"), uDim = u("uDim");

    // Current look, eased toward the target phase's look each frame.
    const cur: Look = structuredClone(LOOKS[lookRef.current ?? useVoiceStore.getState().phase]);
    let level = 0, ring = 0, ringLevel = 0;
    const t0 = performance.now();
    let raf = 0;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const px = Math.round(canvas.clientWidth * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);

      const phase = useVoiceStore.getState().phase;
      const tgt = LOOKS[lookRef.current ?? phase];
      const k = 0.06;
      for (const key of ["a", "b", "rim"] as const) {
        for (let i = 0; i < 3; i++) cur[key][i] += (tgt[key][i] - cur[key][i]) * k;
      }
      cur.swirl += (tgt.swirl - cur.swirl) * k;
      cur.dim += (tgt.dim - cur.dim) * k;

      // Sphere: the assistant's voice only. Quick to swell, a little slower
      // to settle, so it pulses with syllables instead of jittering.
      const speaking = phase === "speaking";
      const want = speaking ? voiceLevels.bot : 0;
      level += (want - level) * (want > level ? 0.45 : 0.18);
      // Outline: shown while a session is live; rides the customer's voice.
      // The mic meter idles around 0.3 on room noise, so that is the floor.
      const live = phase !== "off" && phase !== "error";
      ring += ((live ? 1 : 0) - ring) * 0.08;
      const voice = speaking ? 0 : Math.min(1, Math.max(0, (voiceLevels.mic - 0.3) / 0.5));
      ringLevel += (voice - ringLevel) * (voice > ringLevel ? 0.5 : 0.15);

      gl.uniform1f(uTime, (performance.now() - t0) / 1000);
      gl.uniform1f(uLevel, Math.min(1, level));
      gl.uniform1f(uSwirl, cur.swirl);
      gl.uniform1f(uRing, ring);
      gl.uniform1f(uRingLevel, Math.min(1, ringLevel));
      gl.uniform3fv(uColA, cur.a);
      gl.uniform3fv(uColB, cur.b);
      gl.uniform3fv(uColRim, cur.rim);
      gl.uniform1f(uDim, cur.dim);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      // No loseContext(): React strict mode re-runs this effect on the same
      // canvas, and a lost context cannot be recreated.
      cancelAnimationFrame(raf);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={size ? { width: size, height: size } : undefined}
      aria-hidden
    />
  );
}
