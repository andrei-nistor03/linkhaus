import * as THREE from "three";
import { STRIP_CLIP_GLSL, type StripClipUniforms } from "./stripClip";

const PAPER = "#f5f3ee";

const vertexShader = `
  attribute float aBend;
  varying vec2 vUv;
  varying float vBend;
  void main() {
    vUv = uv;
    vBend = aBend;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Thumbnail and video are cover-fitted into the card, crossfaded by uVideoMix
// and clipped to rounded corners. Textures stay in NoColorSpace and nothing is
// converted on output, so the image's sRGB values reach the screen untouched.
const fragmentShader = `
  uniform sampler2D uImage;
  uniform sampler2D uVideo;
  uniform float uImageAspect;
  uniform float uVideoAspect;
  uniform float uImageReady;
  uniform float uVideoMix;
  uniform float uHover;
  uniform vec3 uPlaceholder;
  uniform vec2 uSize;
  uniform float uRadius;
  varying vec2 vUv;
  varying float vBend;
  ${STRIP_CLIP_GLSL}

  vec2 coverUv(vec2 uv, float mediaAspect) {
    float cardAspect = uSize.x / uSize.y;
    vec2 scale = cardAspect > mediaAspect
      ? vec2(1.0, mediaAspect / cardAspect)
      : vec2(cardAspect / mediaAspect, 1.0);
    // Slow push-in on hover, centered.
    scale *= 1.0 - uHover * 0.035;
    return (uv - 0.5) * scale + 0.5;
  }

  float roundedMask(vec2 uv) {
    vec2 p = (uv - 0.5) * uSize;
    vec2 q = abs(p) - (uSize * 0.5 - uRadius);
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
    float aa = fwidth(d);
    return 1.0 - smoothstep(-aa, 0.0, d);
  }

  void main() {
    vec3 image = texture2D(uImage, coverUv(vUv, uImageAspect)).rgb;
    vec3 video = texture2D(uVideo, coverUv(vUv, uVideoAspect)).rgb;
    vec3 col = mix(uPlaceholder, image, uImageReady);
    col = mix(col, video, uVideoMix);

    // The surface falls into shade as it turns away from the viewer.
    col *= 1.0 - vBend * vBend * 0.5;

    float alpha = roundedMask(vUv) * stripClip();
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createProjectCardMaterial(accent: string, clip: StripClipUniforms) {
  const placeholder = new THREE.Color().setStyle(PAPER, THREE.LinearSRGBColorSpace);
  placeholder.lerp(new THREE.Color().setStyle(accent, THREE.LinearSRGBColorSpace), 0.18);

  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...clip,
      uImage: { value: null as THREE.Texture | null },
      uVideo: { value: null as THREE.Texture | null },
      uImageAspect: { value: 16 / 9 },
      uVideoAspect: { value: 16 / 9 },
      // 0 → 1 once the thumbnail has decoded, so it fades in over the
      // placeholder tint instead of popping.
      uImageReady: { value: 0 },
      uVideoMix: { value: 0 },
      uHover: { value: 0 },
      uPlaceholder: { value: placeholder },
      uSize: { value: new THREE.Vector2(16, 9) },
      uRadius: { value: 0 },
    },
    transparent: true,
  });
}

