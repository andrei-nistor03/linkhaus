import type * as THREE from "three";

// Shared by every material in the strip: hides whatever falls below the
// column's bottom edge (on phones, where the project text sits there), with
// a soft fade. Values are in drawing-buffer pixels, measured from the bottom.
export interface StripClipUniforms {
  [key: string]: THREE.IUniform;
  uClipY: { value: number };
  uClipFade: { value: number };
}

export function createStripClip(): StripClipUniforms {
  return { uClipY: { value: -1e5 }, uClipFade: { value: 1 } };
}

export const STRIP_CLIP_GLSL = `
  uniform float uClipY;
  uniform float uClipFade;
  float stripClip() {
    return smoothstep(uClipY, uClipY + uClipFade, gl_FragCoord.y);
  }
`;
