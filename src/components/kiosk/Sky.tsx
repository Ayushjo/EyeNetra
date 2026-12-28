"use client";

import { useEffect, useRef } from "react";
import { sunAt, type Weather } from "@/lib/sky";

/**
 * The backdrop of the kiosk: the sky over the shop right now. Sun or
 * moon where it stands at this hour, and the clouds, rain or fog outside.
 * Drawn small (≤ 1280 px) at 30 fps. `calm`: the camera is on, and face
 * tracking needs the GPU, so it is drawn smaller and slower; clouds are soft
 * and drift slowly enough not to show it. Without WebGL a plain colour stays.
 */

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime, uAspect, uSun, uAcross, uCloud, uRain, uFog, uStorm;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float corner(vec2 i, vec2 f) {
  float a = 6.2832 * hash(i);
  return dot(vec2(cos(a), sin(a)), f);
}
// Gradient noise, 0..1: value noise leaves blocky edges in soft clouds.
float noise(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 0.5 + 0.85 * mix(mix(corner(i, f), corner(i + vec2(1, 0), f - vec2(1, 0)), u.x),
                          mix(corner(i + vec2(0, 1), f - vec2(0, 1)), corner(i + vec2(1, 1), f - vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
  return v;
}
float streaks(vec2 p, float scale, float speed, float amount) {
  p.x += p.y * 0.14;
  p *= vec2(scale, scale * 0.085);
  p.y += uTime * speed * (0.8 + 0.5 * hash(vec2(floor(p.x), 3.0)));
  vec2 id = floor(p), f = fract(p);
  float h = hash(id);
  float x = abs(f.x - 0.5 - (h - 0.5) * 0.6);
  return smoothstep(0.07, 0.0, x) * smoothstep(0.0, 0.5, f.y) * smoothstep(1.0, 0.7, f.y) * step(1.0 - amount, hash(id + 9.1));
}

void main() {
  float y = vUv.y;
  vec2 p = vec2(vUv.x * uAspect, y);
  float day = smoothstep(-0.10, 0.34, uSun);
  float low = exp(-pow(uSun / 0.20, 2.0));      // sun near the horizon

  vec3 top = mix(vec3(0.030, 0.045, 0.125), vec3(0.42, 0.67, 0.92), day);
  vec3 bot = mix(vec3(0.110, 0.140, 0.290), vec3(0.86, 0.93, 0.985), day);
  top = mix(top, vec3(0.235, 0.245, 0.470), low * 0.85);
  bot = mix(bot, vec3(0.900, 0.520, 0.390), low * 0.90);
  vec3 col = mix(bot, top, smoothstep(0.0, 0.95, y));

  // Sun or moon, crossing left to right and leaving the picture at the top
  // when it is high: a glow, never a second ball beside the assistant.
  float up = abs(uSun);
  vec2 body = vec2(mix(0.10, 0.90, uAcross) * uAspect, mix(0.14, 1.12, smoothstep(0.0, 0.62, up)));
  float d = length(p - body);
  float veil = pow(1.0 - uCloud, 1.5) * 0.95 + 0.05;
  if (uSun > -0.06) {
    vec3 sunCol = mix(vec3(1.0, 0.70, 0.45), vec3(1.0, 0.97, 0.88), day * (1.0 - low));
    col += sunCol * (exp(-d * 2.6) * 0.42 + exp(-d * d * 190.0) * 0.55) * veil;
  } else {
    float stars = 0.0;
    vec2 sp = p * 34.0;
    vec2 sid = floor(sp);
    float sh = hash(sid);
    vec2 at = vec2(hash(sid + 1.7), hash(sid + 4.3)) * 0.7 + 0.15;
    stars = step(0.90, sh) * smoothstep(0.10, 0.0, length(fract(sp) - at)) * (0.55 + 0.45 * sin(uTime * (0.6 + sh) + sh * 40.0));
    float night = smoothstep(-0.06, -0.3, uSun);
    col += vec3(0.85, 0.90, 1.0) * stars * night * (1.0 - uCloud) * smoothstep(0.15, 0.6, y);
    col += vec3(0.75, 0.82, 1.0) * (exp(-d * 3.4) * 0.20 + exp(-d * d * 900.0) * 0.55) * night * veil;
  }

  // Clouds: thicker high up, lit by the hour.
  vec2 q = vec2(p.x * 1.15 + uTime * 0.012, y * 2.5);
  float n = fbm(q + 0.30 * fbm(q * 0.9 - uTime * 0.008));
  float cover = mix(0.50, 0.20, uCloud);
  float c = smoothstep(cover, cover + 0.36, n) * smoothstep(0.10, 0.80, y + 0.45 * uCloud);
  vec3 lit = mix(vec3(0.15, 0.18, 0.31), vec3(0.985, 0.99, 1.0), day);
  lit = mix(lit, vec3(0.86, 0.56, 0.52), low * 0.75);
  vec3 grey = mix(vec3(0.085, 0.10, 0.165), vec3(0.62, 0.68, 0.76), day);
  float heavy = clamp(uCloud * 1.3 - 0.45, 0.0, 1.0);
  // A covered sky loses its colour behind the clouds as well.
  col = mix(col, mix(grey, lit, 0.30), heavy * 0.82);
  col = mix(col, mix(lit, mix(lit, grey * 0.92, smoothstep(0.34, 0.66, n)), heavy), c * 0.85);

  // Rain: darker, with fine slanting streaks.
  col *= 1.0 - 0.38 * uRain;
  float r = streaks(p, 46.0, 3.4, 0.30 * uRain) * 0.55 + streaks(p + 3.7, 78.0, 4.4, 0.42 * uRain) * 0.32;
  col += vec3(0.75, 0.84, 0.95) * r * mix(0.32, 0.50, day);

  // Fog lies low and drifts.
  float fg = uFog * (0.62 + 0.45 * fbm(vec2(p.x * 0.9 - uTime * 0.02, y * 1.6))) * smoothstep(1.7, 0.2, y);
  col = mix(col, mix(vec3(0.24, 0.27, 0.36), vec3(0.88, 0.90, 0.92), day), fg);

  // Storm: far-off light behind the clouds, slow and soft (never a flicker).
  float beat = floor(uTime / 7.0);
  float ph = fract(uTime / 7.0) * 7.0;
  float glow = uStorm * step(0.45, hash(vec2(beat, 2.0))) * smoothstep(0.0, 0.5, ph) * smoothstep(1.8, 0.5, ph);
  col += vec3(0.55, 0.62, 0.85) * glow * 0.30 * smoothstep(0.9, 0.0, length(p - vec2(hash(vec2(beat, 5.0)) * uAspect, 0.95)));

  col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 160.0;   // no banding
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Words on this sky are dark (bright sky) or white. */
export const isBrightSky = (minute: number, w: Weather) => sunAt(minute, w).height > 0.3 && w.rain < 0.3;

export function Sky({ weather, minute, calm = false }: { weather: Weather; minute: number; calm?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const now = useRef({ weather, minute, calm });
  now.current = { weather, minute, calm };

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas?.getContext("webgl", { alpha: false, antialias: false });
    if (!canvas || !gl) return;
    const prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn("[EyeNetra:sky] shader unavailable", gl.getProgramInfoLog(prog));
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const at = Object.fromEntries(
      ["uTime", "uAspect", "uSun", "uAcross", "uCloud", "uRain", "uFog", "uStorm"].map((n) => [n, gl.getUniformLocation(prog, n)]),
    );

    const target = () => {
      const { weather: w, minute: m } = now.current;
      const sun = sunAt(m, w);
      return { uSun: sun.height, uAcross: sun.across, uCloud: w.cloud, uRain: w.rain, uFog: w.fog, uStorm: w.storm ? 1 : 0 };
    };
    const cur = target();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    let last = -Infinity;
    let raf = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      // Rain is fine and fast: calm, it still needs more dots and pictures than clouds.
      const { calm: easy, weather: over } = now.current;
      if (t - last < (still ? 1000 : !easy ? 32 : over.rain ? 40 : 80)) return;
      last = t;
      const scale = Math.min(1, (easy && !over.rain ? 720 : 1280) / Math.max(1, canvas.clientWidth, canvas.clientHeight));
      const w = Math.max(1, Math.round(canvas.clientWidth * scale));
      const h = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      // New weather drifts in rather than jumping; the hour is simply the hour.
      const to = target();
      for (const k of Object.keys(cur) as (keyof typeof cur)[]) {
        cur[k] += (to[k] - cur[k]) * (still || k === "uSun" || k === "uAcross" ? 1 : 0.03);
        gl.uniform1f(at[k], cur[k]);
      }
      gl.uniform1f(at.uTime, still ? 20 : (t - t0) / 1000 + 20);
      gl.uniform1f(at.uAspect, w / h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    };
  }, []);

  const bright = isBrightSky(minute, weather);
  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 h-full w-full ${bright ? "bg-sky-200" : "bg-slate-800"}`}
      aria-hidden
    />
  );
}
