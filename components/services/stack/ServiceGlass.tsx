"use client";

import GlassCanvas, { type GlassFrame } from "@/components/ui/GlassCanvas";
import { GRID_ALPHA, GRID_MAJOR_TILE, GRID_TILE, servicesGrid } from "../ServicesBackdrop";

// A service card's glass, drawn in WebGL where the browser can't bend the
// grid behind it itself (see GlassCanvas): the Services grid, drawn again
// through the lens, frosted as the card's 1.6px blur frosts it.

const f = (n: number) => n.toFixed(4);

// A 1px line blurred by GLASS_BLUR (1.6px) keeps this much of its darkness
// at its middle: 1 / (sigma * sqrt(2 * pi)).
const FROST_PEAK = 1 / (1.6 * Math.sqrt(2 * Math.PI));

const glsl = `
  // The grid layer's top left on screen.
  uniform vec2 uGrid;
  // The mask layer: its left, top, width and height on screen, and its fade
  // in and fade out (from, to; from its top).
  uniform vec4 uMaskBox;
  uniform vec4 uMaskY;
  // The lit spot (desktop): its middle on screen, its radii, and whether
  // it's there.
  uniform vec4 uLight;
  uniform float uLightOn;

  // A grid line (1px, at the start of each tile) seen through frosted glass.
  float frosted(float p, float tile) {
    float d = abs(mod(p - 0.5 + tile * 0.5, tile) - tile * 0.5);
    return exp(-0.5 * d * d / (GLASS_BLUR * GLASS_BLUR)) * ${f(FROST_PEAK)};
  }

  float lines(vec2 g, float minor, float major) {
    return 1.0
      - (1.0 - major * frosted(g.y, ${f(GRID_MAJOR_TILE)}))
      * (1.0 - major * frosted(g.x, ${f(GRID_MAJOR_TILE)}))
      * (1.0 - minor * frosted(g.y, ${f(GRID_TILE)}))
      * (1.0 - minor * frosted(g.x, ${f(GRID_TILE)}));
  }

  vec4 backdropAt(vec2 screen) {
    vec2 g = screen - uGrid;
    float alpha = lines(g, ${f(GRID_ALPHA.minorDim)}, ${f(GRID_ALPHA.majorDim)});
    if (uLightOn > 0.5) {
      float spot = 1.0 - clamp(length((screen - uLight.xy) / uLight.zw) / 0.7, 0.0, 1.0);
      float lit = lines(g, ${f(GRID_ALPHA.minorLit)}, ${f(GRID_ALPHA.majorLit)}) * spot;
      alpha = 1.0 - (1.0 - alpha) * (1.0 - lit);
    }

    // The backdrop's own fades, top to bottom and at the sides.
    float y = screen.y - uMaskBox.y;
    alpha *= clamp((y - uMaskY.x) / max(uMaskY.y - uMaskY.x, 1.0), 0.0, 1.0);
    alpha *= 1.0 - clamp((y - uMaskY.z) / max(uMaskY.w - uMaskY.z, 1.0), 0.0, 1.0);
    float x = (screen.x - uMaskBox.x) / max(uMaskBox.z, 1.0);
    alpha *= clamp(x / 0.3, 0.0, 1.0) * clamp((1.0 - x) / 0.3, 0.0, 1.0);

    return vec4(GLASS_INK * alpha, alpha);
  }
`;

const px = (value: string) => parseFloat(value) || 0;

function update({ u, canvas }: GlassFrame) {
  const { mask, grid, light } = servicesGrid;
  if (!mask || !grid) return false;
  // Covered by the next card but for a shaded strip: left as it is.
  if (canvas.parentElement?.classList.contains("svc-covered")) return false;

  const g = grid.getBoundingClientRect();
  const m = mask.getBoundingClientRect();
  // ServicesBackdrop's GRID_MASK, in px.
  const vh = px(document.documentElement.style.getPropertyValue("--vh")) || window.innerHeight / 100;
  const section = mask.closest("section");
  const headEnd = px(section?.style.getPropertyValue("--head-end") ?? "") || vh * 40;
  const fade = (window.innerWidth >= 640 ? 8 : 7) * vh;
  const maskY = [headEnd - vh * 8, headEnd + vh * 14, m.height - fade - vh * 12, m.height - fade * 0.4 - vh * 12];

  u.set("uGrid", g.left, g.top);
  u.set("uMaskBox", m.left, m.top, m.width, m.height);
  u.set("uMaskY", maskY[0], maskY[1], maskY[2], maskY[3]);
  let lightKey = "";
  if (light) {
    const gx = px(light.style.getPropertyValue("--gx")) / 100;
    const gy = px(light.style.getPropertyValue("--gy")) / 100;
    u.set("uLight", g.left + gx * g.width, g.top + gy * g.height, g.width * 0.26, g.height * 0.22);
    u.set("uLightOn", 1);
    lightKey = `${gx.toFixed(4)},${gy.toFixed(4)}`;
  } else {
    u.set("uLightOn", 0);
  }
  return `${g.left.toFixed(1)},${g.top.toFixed(1)},${m.left.toFixed(1)},${m.top.toFixed(1)},${m.height.toFixed(0)},${maskY.map((v) => v.toFixed(0)).join()},${lightKey}`;
}

const MILK: [number, number] = [0.55, 0.28];

export default function ServiceGlass() {
  return <GlassCanvas glsl={glsl} milk={MILK} update={update} />;
}
