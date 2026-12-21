"use client";

import { useEffect, useRef } from "react";
import { gsap } from "@/lib/gsap";
import { glassBevel, glassGlsl } from "@/lib/glassGlsl";

// A glass panel drawn in WebGL, as the Work section's is (ContourField):
// placed inside a panel, under its content, it fills the panel with the same
// glass, bending what's behind towards the rim with a hint of color fringing.
//
// CSS can only bend a backdrop with an SVG filter in backdrop-filter, which
// only desktop Chromium draws. Elsewhere (Safari, every iPhone browser,
// phones) the panels use this instead. WebGL can't read the page behind
// either, so each panel draws its own backdrop again, at bent coordinates:
// its `glsl` defines `vec4 backdropAt(vec2 screen)`, the premultiplied color
// of what's behind a point of the screen (viewport CSS px), frosted.
//
// The panel needs a stacking context (the canvas sits at z-index -1, above
// its background and under its content) and its own corners.

export interface GlassUniforms {
  set: (name: string, ...values: number[]) => void;
  setArray: (name: string, size: 2 | 4, values: Float32Array) => void;
}

export interface GlassFrame {
  u: GlassUniforms;
  gl: WebGLRenderingContext;
  canvas: HTMLCanvasElement;
  // The panel on screen (transforms included).
  rect: DOMRect;
}

interface GlassCanvasProps {
  glsl: string;
  // The milky tint: how much white at the top left and at the bottom right.
  milk: [number, number];
  // Every frame while on screen: sets the backdrop's uniforms and returns a
  // key of everything they were set from (the panel is only drawn again when
  // the key or the panel's place changes), or false to leave it as it is.
  update: (frame: GlassFrame) => string | false;
}

const vertexShader = `
  attribute vec2 position;
  void main() {
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const fragmentHead = `
  precision highp float;
  ${glassGlsl}
  // The panel's layout size, its top left on screen and its scale there,
  // in CSS px.
  uniform vec2 uSize;
  uniform vec2 uOrigin;
  uniform float uScale;
  uniform float uDpr;
  uniform float uBevel;
  uniform vec2 uMilk;
`;

const fragmentMain = `
  void main() {
    vec2 local = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
    vec2 halfSize = uSize * 0.5;
    Glass g = glassShape(local - halfSize, halfSize, uBevel);

    vec2 seen = uOrigin + glassSeen(local, g) * uScale;
    // Splitting the colors along the bend.
    vec2 split = g.lensNormal * GLASS_DISPERSION * g.bend * uScale;
    vec4 r = backdropAt(seen - split);
    vec4 gr = backdropAt(seen);
    vec4 b = backdropAt(seen + split);
    vec3 back = GLASS_PAPER * (1.0 - vec3(r.a, gr.a, b.a)) + vec3(r.r, gr.g, b.b);

    // A milky tint, a little stronger towards the top left.
    float milk = mix(uMilk.x, uMilk.y, glassDiagonal(local / max(uSize, vec2(1.0))));
    vec3 color = glassLight(mix(back, vec3(1.0), milk), g);

    float coverage = clamp(0.5 - g.edge, 0.0, 1.0);
    gl_FragColor = vec4(min(color, vec3(1.0)) * coverage, coverage);
  }
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export default function GlassCanvas({ glsl, milk, update }: GlassCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const updateRef = useRef(update);
  updateRef.current = update;
  const milkRef = useRef(milk);
  milkRef.current = milk;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
    if (!gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, vertexShader);
    const fs = compile(gl, gl.FRAGMENT_SHADER, fragmentHead + glsl + fragmentMain);
    const program = gl.createProgram();
    if (!vs || !fs || !program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const locations = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
      return locations.get(name) ?? null;
    };
    const u: GlassUniforms = {
      set: (name, ...v) => {
        const l = at(name);
        if (!l) return;
        if (v.length === 1) gl.uniform1f(l, v[0]);
        else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
        else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
        else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
      },
      setArray: (name, size, values) => {
        const l = at(name);
        if (!l) return;
        if (size === 2) gl.uniform2fv(l, values);
        else gl.uniform4fv(l, values);
      },
    };

    let lastKey = "";
    const render = () => {
      const width = canvas.offsetWidth;
      const height = canvas.offsetHeight;
      if (width < 2 || height < 2) return;
      const rect = canvas.getBoundingClientRect();
      const key = updateRef.current({ u, gl, canvas, rect });
      if (key === false) return;
      // Soft glass loses nothing at 2x; the rim's fine line stays crisp.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const full = `${key}|${rect.left.toFixed(1)},${rect.top.toFixed(1)},${rect.width.toFixed(1)},${width}x${height}@${dpr}`;
      if (full === lastKey) return;
      lastKey = full;

      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      u.set("uSize", width, height);
      u.set("uOrigin", rect.left, rect.top);
      u.set("uScale", rect.width / width);
      u.set("uDpr", w / width);
      u.set("uBevel", glassBevel(window.innerWidth));
      u.set("uMilk", milkRef.current[0], milkRef.current[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    // Drawn last on the ticker, after whatever moves the panel or its
    // backdrop this frame.
    let running = false;
    const start = () => {
      if (running) return;
      running = true;
      lastKey = "";
      gsap.ticker.add(render);
    };
    const stop = () => {
      if (!running) return;
      running = false;
      gsap.ticker.remove(render);
    };
    const visibility = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
    visibility.observe(canvas);

    return () => {
      stop();
      visibility.disconnect();
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buffer);
      // Not lost on purpose: the canvas may be set up again (the context
      // goes with it once it's removed).
    };
  }, [glsl]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 block h-full w-full"
      style={{ borderRadius: "inherit" }}
    />
  );
}
