"use client";

import * as THREE from "three";

// The hero's reveal: where the mouse has stirred the water (see heroFluid.ts)
// the concrete house is cut away and the glass one shows. Every material of
// both houses reads the fluid's dye, one value per pixel of the canvas.
//
// The cut isn't at a fixed level of dye: the level drifts with slowly moving,
// warped noise, so the opening's edge is always ragged and foamy, and even
// freshly stirred water never shows as a round blob.
export const lensMask = {
  uLensMask: { value: null as THREE.Texture | null },
  // The canvas's drawing buffer, in pixels.
  uLensResolution: { value: new THREE.Vector2(1, 1) },
  // Seconds, moving the foam; and the device pixel ratio, so its size is
  // set in CSS px.
  uLensTime: { value: 0 },
  uLensPixelRatio: { value: 1 },
};

// Width of the bright line along the reveal's edge, in pixels.
const RING_WIDTH = 1.5;
// Size of the foam's larger blotches, in CSS px.
const FOAM_SCALE = 22;
// How far the cut level swings either side of half: higher, raggeder.
const FOAM_AMOUNT = 0.36;

const f = (n: number) => n.toFixed(2);

const foamGlsl = `
uniform sampler2D uLensMask;
uniform vec2 uLensResolution;
uniform float uLensTime;
uniform float uLensPixelRatio;

float lensHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float lensNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(lensHash(i), lensHash(i + vec2(1.0, 0.0)), u.x),
    mix(lensHash(i + vec2(0.0, 1.0)), lensHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Where the cut falls at this pixel: half, give or take the foam. Warped
// noise, so the blotches curl like ink instead of sitting on a grid.
float lensThreshold(vec2 fragCoord) {
  vec2 p = fragCoord / uLensPixelRatio / ${f(FOAM_SCALE)};
  float t = uLensTime;
  vec2 warp = vec2(
    lensNoise(p * 0.7 + vec2(t * 0.15, 0.0)),
    lensNoise(p * 0.7 + vec2(5.2, -t * 0.12))
  );
  p += (warp - 0.5) * 1.6;
  float n = lensNoise(p + t * 0.1) * 0.6
    + lensNoise(p * 2.3 - t * 0.2) * 0.3
    + lensNoise(p * 5.1 + t * 0.3) * 0.1;
  return 0.5 + (n - 0.5) * 2.0 * ${f(FOAM_AMOUNT)};
}
`;

// "hide": the material disappears inside the reveal (the concrete house, on
// top). "show": it only appears inside it (the glass house, underneath).
export function applyLens(material: THREE.Material, mode: "hide" | "show", ring = false) {
  if (material.userData.lens) return;
  material.userData.lens = mode;
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, lensMask);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `${foamGlsl}
void main() {
  float lensDye = texture2D(uLensMask, gl_FragCoord.xy / uLensResolution).r;
  // Above zero inside the reveal.
  float lensValue = lensDye > 0.02 ? lensDye - lensThreshold(gl_FragCoord.xy) : -1.0;
  if (lensValue ${mode === "hide" ? ">" : "<"} 0.0) discard;`,
      )
      .replace(
        "#include <dithering_fragment>",
        ring
          ? `#include <dithering_fragment>
  float lensRing = 1.0 - smoothstep(0.0, fwidth(lensValue) * ${RING_WIDTH.toFixed(1)}, lensValue);
  gl_FragColor = mix(gl_FragColor, vec4(1.0), lensRing * 0.6);`
          : "#include <dithering_fragment>",
      );
  };
  material.customProgramCacheKey = () => `lens-${mode}-${ring ? 1 : 0}`;
  material.needsUpdate = true;
}
