"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { galleryState } from "@/lib/galleryState";
import { BACKGROUND_PARALLAX } from "@/lib/galleryLayout";

// Topographic contour lines behind the cards, drawn flat across the whole
// stage (only the cards bend). The terrain reshapes very slowly, drifts up a
// little as the page scrolls, and ripples with scroll speed.
//
// Also draws the glass panel behind the project text. The map is the only
// thing behind it, so rather than blurring a snapshot (all CSS can do), the
// glass works out the map again at bent coordinates: near its rim it shows
// what lies just past the edge, squeezed in like a curved lens would, with
// a hint of color fringing, the way Apple's Liquid Glass bends what's behind.

// Feature size of the terrain, in CSS px.
const SCALE = 520;
// Contour lines per unit of terrain height; every fifth one is heavier.
const LEVELS = 13;
// How far the terrain drifts per px scrolled: it's the surface the cards'
// shadows fall on, so it moves at the same depth as they do.
const DRIFT = BACKGROUND_PARALLAX;
// Soft top and bottom edges, so the field never ends on a hard line while
// the stage arrives or leaves with the page.
const EDGE_FADE = 140;
// As the stage rises in from the hero, the lines spread out from behind the
// section's title (the middle of the stage) instead of sliding in as a band.
// From/to: how far the stage's top is from the top of the screen, as a
// fraction of the viewport height (negative: already stuck and scrolling).
const REVEAL_FROM = 0.55;
const REVEAL_TO = -0.2;
// Width of the soft front of that spreading edge, in CSS px.
const REVEAL_SOFTNESS = 320;

// Glass, in CSS px.
const GLASS_RADIUS = 22;
// Width of the curved rim that catches the light: this on large screens,
// narrower on small ones.
const GLASS_BEVEL = 42;
const GLASS_BEVEL_MIN = 18;
// The lens, where what's behind gets bent, reaches much further in than the
// rim: this fraction of the way from the edge to the panel's middle (along
// its shorter side), never less than the rim.
const GLASS_LENS_FRACTION = 0.8;
// How far past the edge the lens reaches for what it shows at the very edge,
// relative to the lens's width.
const GLASS_REFRACTION = 0.9;
// Color fringing at the rim.
const GLASS_DISPERSION = 8;
// Frosting: lines seen through the glass are blurred (Gaussian, this radius
// in CSS px), keeping this much of their darkness at their middle.
const GLASS_BLUR = 1.6;
const GLASS_BLUR_INK = 0.55;

// Handover to Services: as the stage scrolls away, the contours' bottom fade
// deepens from EDGE_FADE to this fraction of the stage, over this much of a
// screen of scrolling. They thin out to plain paper, leaving a clean band
// for the Services heading, below which that section's grid fades in.
const LEAVE_FADE = 0.55;
const LEAVE_SPAN = 0.45;

const f = (n: number) => n.toFixed(2);

// Shared by both shaders: the terrain, and where a point on the screen lands
// on it once the drift and the scroll ripple are applied.
const terrainGlsl = `
  uniform float uTime;
  uniform float uDrift;
  uniform float uRipple;
  uniform float uDpr;
  uniform vec2 uCanvas;

  // Simplex noise, Ashima Arts / Stefan Gustavson (MIT).
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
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
    i = mod289(i);
    vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0))
      + i.x + vec4(0.0, i1.x, i2.x, 1.0));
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
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  float terrain(vec2 p) {
    float t = uTime * 0.02;
    return snoise(vec3(p, t)) * 0.65
      + snoise(vec3(p * 2.1 + 7.3, t * 1.4)) * 0.25
      + snoise(vec3(p * 4.3 - 3.1, t * 1.9)) * 0.1;
  }

  // Screen point (CSS px, y down) to contour height.
  float contourHeight(vec2 screen) {
    vec2 px = screen;
    px.y += uDrift;
    // Scroll speed sends a gentle wave across the lines.
    px.x += sin(px.y * 0.011 + uTime * 2.2) * uRipple * 26.0;
    px.y += sin(px.x * 0.008 - uTime * 1.7) * uRipple * 14.0;
    return terrain(px / ${f(SCALE)}) * ${f(LEVELS)};
  }

  // How much ink a contour height gets, given how fast it changes per pixel.
  float contourInk(float h, float w) {
    float d = abs(fract(h - 0.5) - 0.5) / max(w, 1e-4);
    float index = step(abs(mod(floor(h + 0.5), 5.0)), 0.5);
    float line = 1.0 - smoothstep(0.0, mix(1.0, 1.9, index), d);
    return line * mix(0.17, 0.34, index);
  }

  vec2 screenPoint() {
    return vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uDpr;
  }
`;

const fieldVertexShader = `
  void main() {
    // A full-screen triangle pair, independent of the 3D camera.
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fieldFragmentShader = `
  ${terrainGlsl}
  uniform float uTextEdge;
  uniform float uReveal;
  // Height of the bottom fade, in CSS px.
  uniform float uBottomFade;

  void main() {
    vec2 screen = screenPoint();
    float h = contourHeight(screen);
    float alpha = contourInk(h, fwidth(h));

    // A touch lighter behind the project text.
    alpha *= mix(0.7, 1.0, smoothstep(uTextEdge - 200.0, uTextEdge, screen.x));

    vec2 center = uCanvas / uDpr * 0.5;
    float reach = length(center) + ${f(REVEAL_SOFTNESS)};
    float front = uReveal * reach;
    alpha *= 1.0 - smoothstep(front - ${f(REVEAL_SOFTNESS)}, front, length(screen - center));
    float y = uCanvas.y / uDpr - screen.y;
    alpha *= smoothstep(0.0, uBottomFade, y);
    alpha *= smoothstep(uCanvas.y / uDpr, uCanvas.y / uDpr - ${f(EDGE_FADE)}, y);
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(vec3(0.051), alpha);
  }
`;

// Only covers the panel (plus a pixel for its anti-aliased edge), so the
// extra work is limited to the area behind the text.
const glassVertexShader = `
  uniform vec4 uPanel;
  uniform vec2 uCanvas;
  uniform float uDpr;
  void main() {
    vec2 css = uPanel.xy - 1.0 + (position.xy * 0.5 + 0.5) * (uPanel.zw + 2.0);
    vec2 clip = css / (uCanvas / uDpr) * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  }
`;

const glassFragmentShader = `
  ${terrainGlsl}
  // x, y (top-left), width, height, in CSS px.
  uniform vec4 uPanel;
  uniform float uAlpha;

  const vec3 PAPER = vec3(0.961, 0.953, 0.933);
  const vec3 INK = vec3(0.051);
  const float RADIUS = ${f(GLASS_RADIUS)};
  uniform float uBevel;
  const float BLUR = ${f(GLASS_BLUR)};

  // A contour line seen through frosted glass: the same lines, spread out
  // into soft bands. Distance to the nearest line, in px, through a
  // Gaussian (w is per device pixel, hence uDpr); the heavier index lines
  // spread a little wider.
  float frostedInk(float h, float w) {
    float d = abs(fract(h - 0.5) - 0.5) / max(w, 1e-4);
    float index = step(abs(mod(floor(h + 0.5), 5.0)), 0.5);
    float sigma = BLUR * uDpr * mix(1.0, 1.3, index);
    return exp(-0.5 * d * d / (sigma * sigma)) * mix(0.17, 0.34, index) * ${f(GLASS_BLUR_INK)};
  }

  void main() {
    vec2 screen = screenPoint();
    vec2 halfSize = uPanel.zw * 0.5;
    vec2 local = screen - (uPanel.xy + halfSize);
    float radius = min(RADIUS, min(halfSize.x, halfSize.y));
    vec2 q = abs(local) - halfSize + radius;
    // Signed distance to the rounded edge: negative inside.
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
    float depth = -edge;

    // Outward direction of the nearest edge (diagonal around the corners).
    vec2 normal = max(q.x, q.y) > 0.0
      ? normalize(max(q, 0.0))
      : (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
    normal *= sign(local + 1e-4);

    // 1 at the very edge, 0 once past the curved rim (lighting only).
    float rim = clamp(1.0 - depth / uBevel, 0.0, 1.0);
    // The lens: 1 at the edge, easing to 0 well inside the panel.
    // Measured against the panel's shape rounded as much as the lens is wide,
    // so the bend turns smoothly around the corners instead of creasing
    // along their diagonals.
    float lensWidth = max(uBevel, min(halfSize.x, halfSize.y) * ${f(GLASS_LENS_FRACTION)});
    float lensRadius = min(lensWidth, min(halfSize.x, halfSize.y));
    vec2 lq = abs(local) - halfSize + lensRadius;
    float lensDepth = lensRadius - length(max(lq, 0.0));
    vec2 lensNormal = normalize(max(lq, 1e-4)) * sign(local + 1e-4);
    float lens = max(lq.x, lq.y) > 0.0 ? clamp(1.0 - lensDepth / lensWidth, 0.0, 1.0) : 0.0;
    float bend = lens * lens;

    // The lens shows what lies beyond the edge, pulled inwards.
    vec2 seen = screen + lensNormal * lensWidth * ${f(GLASS_REFRACTION)} * bend;
    float h = contourHeight(seen);
    float w = fwidth(h);
    // Splitting the colors along the bend: a first-order shift of the
    // height, so it costs no extra trips through the noise.
    vec2 slope = vec2(dFdx(h), -dFdy(h)) * uDpr;
    float spread = dot(slope, lensNormal) * ${f(GLASS_DISPERSION)} * bend;
    vec3 ink = vec3(frostedInk(h - spread, w), frostedInk(h, w), frostedInk(h + spread, w));

    // A light, milky tint, a little stronger towards the top left.
    vec2 uv = (screen - uPanel.xy) / max(uPanel.zw, vec2(1.0));
    float tint = mix(0.55, 0.28, clamp((uv.x + uv.y) * 0.5, 0.0, 1.0));
    vec3 color = mix(PAPER, vec3(1.0), tint);
    color = mix(color, INK, ink);

    // Light catching the curved rim, brightest where it faces the top left
    // or the bottom right, plus a fine bright line all the way around.
    vec2 light = normalize(vec2(-0.6, -0.8));
    float facing = abs(dot(normal, light));
    color += pow(rim, 5.0) * (0.35 + 0.65 * facing * facing) * 0.75;
    color += smoothstep(1.4, 0.0, depth) * 0.35;
    // The inner part of the rim curves away from the light: a faint shade.
    color -= smoothstep(0.0, 1.0, rim) * (1.0 - rim) * 0.05;

    float coverage = clamp(0.5 - edge, 0.0, 1.0) * uAlpha;
    if (coverage < 0.003) discard;
    gl_FragColor = vec4(min(color, vec3(1.0)), coverage);
  }
`;

export default function ContourField({
  textEdge,
  reducedMotion,
}: {
  // Where the cards' column starts, in CSS px from the stage's left edge.
  textEdge: number;
  reducedMotion: boolean;
}) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: fieldVertexShader,
        fragmentShader: fieldFragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uDrift: { value: 0 },
          uRipple: { value: 0 },
          uDpr: { value: 1 },
          uCanvas: { value: new THREE.Vector2(1, 1) },
          uTextEdge: { value: 0 },
          uReveal: { value: 1 },
          uBottomFade: { value: EDGE_FADE },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);

  // Shares the field's uniform objects, so both always see the same terrain.
  const glassMaterial = useMemo(() => {
    const u = material.uniforms;
    return new THREE.ShaderMaterial({
      vertexShader: glassVertexShader,
      fragmentShader: glassFragmentShader,
      uniforms: {
        uTime: u.uTime,
        uDrift: u.uDrift,
        uRipple: u.uRipple,
        uDpr: u.uDpr,
        uCanvas: u.uCanvas,
        uPanel: { value: new THREE.Vector4(0, 0, 0, 0) },
        uAlpha: { value: 0 },
        uBevel: { value: GLASS_BEVEL },
      },
      // The vertex shader flips y (CSS px run downwards), which turns the
      // quad's back to the camera.
      side: THREE.DoubleSide,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
  }, [material]);
  useEffect(() => () => glassMaterial.dispose(), [glassMaterial]);

  const geometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const glassRef = useRef<THREE.Mesh>(null);

  const lastScroll = useRef<number | null>(null);
  const ripple = useRef(0);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30);
    const u = material.uniforms;
    const dpr = state.viewport.dpr;
    u.uDpr.value = dpr;
    u.uCanvas.value.set(state.size.width * dpr, state.size.height * dpr);
    u.uTextEdge.value = textEdge;

    const { panel, leave } = galleryState;
    glassMaterial.uniforms.uPanel.value.set(panel.x, panel.y - leave.y, panel.width, panel.height);
    glassMaterial.uniforms.uAlpha.value = panel.alpha * leave.alpha;
    glassMaterial.uniforms.uBevel.value = THREE.MathUtils.clamp(state.size.width * 0.03, GLASS_BEVEL_MIN, GLASS_BEVEL);
    if (glassRef.current) glassRef.current.visible = panel.alpha * leave.alpha > 0.003 && panel.width > 0;

    // While the stage is stuck the terrain drifts with the scroll; before
    // and after, the stage itself is already moving with the page.
    const scroll = THREE.MathUtils.clamp(galleryState.scroll, 0, galleryState.stuckRange);
    u.uDrift.value = scroll * DRIFT;

    // Handover to Services: the bottom fade deepens as the stage leaves.
    // Tied to the scroll, not to time, so it runs with reduced motion too.
    const height = state.size.height;
    const leaving = THREE.MathUtils.smoothstep(
      galleryState.scroll - galleryState.stuckRange,
      0,
      height * LEAVE_SPAN,
    );
    u.uBottomFade.value = THREE.MathUtils.lerp(EDGE_FADE, height * LEAVE_FADE, leaving);

    if (reducedMotion) {
      u.uReveal.value = 1;
      return;
    }
    const arrival = (galleryState.scroll / state.size.height + REVEAL_FROM) / (REVEAL_FROM - REVEAL_TO);
    const reveal = THREE.MathUtils.clamp(arrival, 0, 1);
    u.uReveal.value = reveal * (2 - reveal); // eases out

    u.uTime.value = state.clock.elapsedTime;
    const speed = lastScroll.current === null ? 0 : Math.abs(scroll - lastScroll.current) / Math.max(delta, 1e-3);
    lastScroll.current = scroll;
    const target = Math.min(1, speed / 2200);
    // Quick to swell, slow to settle.
    const ease = target > ripple.current ? delta * 6 : delta * 1.2;
    ripple.current += (target - ripple.current) * Math.min(1, ease);
    u.uRipple.value = ripple.current;
  });

  return (
    <>
      <mesh
        geometry={geometry}
        material={material}
        renderOrder={-1}
        frustumCulled={false}
        raycast={() => null}
      />
      {/* Above the cards' shadows, under the cards. */}
      <mesh
        ref={glassRef}
        geometry={geometry}
        material={glassMaterial}
        renderOrder={-0.25}
        frustumCulled={false}
        visible={false}
        raycast={() => null}
      />
    </>
  );
}
