"use client";

import { useEffect, useRef, useState } from "react";

// Glass edge distortion for DOM panels (the service cards, the contact
// form): the same lens as the Work section's glass panel (see ContourField),
// as an SVG displacement filter used in their backdrop-filter. Near the rim
// a panel shows what lies beyond its edge, pulled inwards; deeper in, the
// view is left as it is.
//
// Only desktop Chromium renders SVG filters in backdrop-filter. Elsewhere
// (useWebGLGlass) the root never gets data-glass-lens, and the panels draw
// the same glass in WebGL instead (GlassCanvas).

// Mirrors ContourField: GLASS_BEVEL(_MIN) (3% of the viewport width), its
// GLASS_LENS_FRACTION and GLASS_REFRACTION.
const BEVEL = 42;
const BEVEL_MIN = 18;
const LENS_FRACTION = 0.8;
const REFRACTION = 0.9;
// Color fringing at the rim: red and blue are bent this many px further and
// less far than green, at the very edge.
const DISPERSION = 3;
// The map is drawn at this fraction of the card's size and stretched: it's
// smooth, so it loses nothing, and it's 1/9 the pixels to compute.
const MAP_SCALE = 1 / 3;

function supportsBackdropSvgFilters() {
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData
    ?.brands;
  // Touch screens are left out: Chromium on phones doesn't reliably draw
  // them either.
  return !!brands?.some((b) => b.brand === "Chromium") && !window.matchMedia("(pointer: coarse)").matches;
}

/** Whether the glass panels need drawing in WebGL (GlassCanvas): wherever
 *  the browser can't bend their backdrop itself. False until mounted. */
export function useWebGLGlass() {
  const [value, setValue] = useState(false);
  useEffect(() => {
    if (supportsBackdropSvgFilters()) return;
    const gl = document.createElement("canvas").getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    setValue(!!gl);
  }, []);
  return value;
}

// Red and green hold how far (and which way) each point looks outwards,
// 0.5 meaning straight through; feDisplacementMap scales that by `scale`.
function drawLensMap(width: number, height: number) {
  const w = Math.max(1, Math.round(width * MAP_SCALE));
  const h = Math.max(1, Math.round(height * MAP_SCALE));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const halfX = width / 2;
  const halfY = height / 2;
  const bevel = Math.min(BEVEL, Math.max(BEVEL_MIN, window.innerWidth * 0.03));
  const lensWidth = Math.max(bevel, Math.min(halfX, halfY) * LENS_FRACTION);
  // Measured against the card's shape rounded as much as the lens is wide,
  // so the bend turns smoothly around the corners.
  const lensRadius = Math.min(lensWidth, halfX, halfY);
  const image = ctx.createImageData(w, h);
  const data = image.data;

  for (let py = 0; py < h; py++) {
    const ly = (py + 0.5) / MAP_SCALE - halfY;
    const qy = Math.abs(ly) - halfY + lensRadius;
    for (let px = 0; px < w; px++) {
      const lx = (px + 0.5) / MAP_SCALE - halfX;
      const qx = Math.abs(lx) - halfX + lensRadius;
      let dx = 0;
      let dy = 0;
      if (qx > 0 || qy > 0) {
        const mx = Math.max(qx, 1e-4);
        const my = Math.max(qy, 1e-4);
        const length = Math.hypot(mx, my);
        const depth = lensRadius - Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
        const lens = Math.min(1, Math.max(0, 1 - depth / lensWidth));
        const bend = lens * lens;
        dx = (mx / length) * Math.sign(lx || 1) * bend;
        dy = (my / length) * Math.sign(ly || 1) * bend;
      }
      const i = (py * w + px) * 4;
      data[i] = Math.round((0.5 + dx * 0.5) * 255);
      data[i + 1] = Math.round((0.5 + dy * 0.5) * 255);
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return { url: canvas.toDataURL(), scale: lensWidth * REFRACTION * 2 };
}

interface GlassLensFilterProps {
  // The filter's id, for `backdrop-filter: url(#id)`.
  id: string;
  // A panel to size the map from (all panels using this filter must share
  // its size), and the root that gets data-glass-lens once it's ready.
  getCard: () => HTMLElement | null;
  getRoot: () => HTMLElement | null;
}

export default function GlassLensFilter({ id, getCard, getRoot }: GlassLensFilterProps) {
  const filterRef = useRef<SVGFilterElement>(null);
  const imageRef = useRef<SVGFEImageElement>(null);
  const displaceRefs = useRef<(SVGFEDisplacementMapElement | null)[]>([]);

  useEffect(() => {
    const card = getCard();
    const root = getRoot();
    const filter = filterRef.current;
    const image = imageRef.current;
    if (!card || !root || !filter || !image) return;
    if (!supportsBackdropSvgFilters()) return;

    let lastKey = "";
    const update = () => {
      // Layout size: transforms (a covered card's scale) don't change it.
      const width = card.offsetWidth;
      const height = card.offsetHeight;
      const key = `${width}x${height}w${window.innerWidth}`;
      if (key === lastKey || width < 2 || height < 2) return;
      lastKey = key;
      const map = drawLensMap(width, height);
      if (!map) return;
      for (const el of [filter, image]) {
        el.setAttribute("width", String(width));
        el.setAttribute("height", String(height));
      }
      image.setAttribute("href", map.url);
      // Red, green, blue: each bent a little differently, for the fringing.
      [map.scale + DISPERSION * 2, map.scale, map.scale - DISPERSION * 2].forEach((scale, i) =>
        displaceRefs.current[i]?.setAttribute("scale", scale.toFixed(1)),
      );
      root.dataset.glassLens = "on";
    };

    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    });
    observer.observe(card);
    update();

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      delete root.dataset.glassLens;
    };
  }, [getCard, getRoot]);

  return (
    <svg aria-hidden="true" width="0" height="0" className="pointer-events-none absolute">
      <filter
        ref={filterRef}
        id={id}
        filterUnits="userSpaceOnUse"
        primitiveUnits="userSpaceOnUse"
        x="0"
        y="0"
        width="1"
        height="1"
        colorInterpolationFilters="sRGB"
      >
        <feImage ref={imageRef} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="lens" />
        {/* Each color channel bent a little differently, then added back up. */}
        {(["1 0 0 0 0", "0 1 0 0 0", "0 0 1 0 0"] as const).map((row, i) => {
          const rows = ["0 0 0 0 0", "0 0 0 0 0", "0 0 0 0 0"];
          rows[i] = row;
          return [
            <feDisplacementMap
              key={`d${i}`}
              ref={(el) => {
                displaceRefs.current[i] = el;
              }}
              in="SourceGraphic"
              in2="lens"
              scale="0"
              xChannelSelector="R"
              yChannelSelector="G"
              result={`bent${i}`}
            />,
            <feColorMatrix
              key={`c${i}`}
              in={`bent${i}`}
              type="matrix"
              values={`${rows.join(" ")} 0 0 0 1 0`}
              result={`channel${i}`}
            />,
          ];
        })}
        <feComposite in="channel0" in2="channel1" operator="arithmetic" k2="1" k3="1" result="rg" />
        <feComposite in="rg" in2="channel2" operator="arithmetic" k2="1" k3="1" />
      </filter>
    </svg>
  );
}
