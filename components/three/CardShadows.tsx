"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { BACKGROUND_DEPTH, CAMERA_DISTANCE } from "@/lib/galleryLayout";
import { STRIP_CLIP_GLSL, type StripClipUniforms } from "./stripClip";
import type { ColumnRect } from "./GalleryScene";

// Real, live shadows: two lights shine past the cards onto a shadow-only
// surface that lies behind them, at the contour map's depth. Their shapes,
// their curve near the screen's edges and their parallax all come from the
// actual 3D layout. Variance shadow maps give the soft edge of an object held
// well above a surface; every card floats at the same height, so the same
// softness everywhere is physically right.
//
// Kept cheap: the maps are small, and they're only redrawn when a card has
// moved (ProjectCard flags it), not every frame.

// Where the key light sits relative to the surface: up and to the left of
// the viewer. Sets how far shadows fall from their cards (down and right).
const KEY_DIRECTION = new THREE.Vector3(-0.05, 0.13, 1).normalize();
// A broad light from almost straight ahead, for the faint, wide shade that
// surrounds a floating object.
const FILL_DIRECTION = new THREE.Vector3(0, 0.03, 1).normalize();
const SHADOW_COLOR = "#1a1510";

export default function CardShadows({
  column,
  lite,
  clip,
}: {
  column: ColumnRect;
  // Touch devices get smaller maps.
  lite: boolean;
  clip: StripClipUniforms;
}) {
  const gl = useThree((s) => s.gl);
  const { width, height } = useThree((s) => s.size);
  const keyRef = useRef<THREE.DirectionalLight>(null);
  const fillRef = useRef<THREE.DirectionalLight>(null);

  const depth = column.height * CAMERA_DISTANCE * BACKGROUND_DEPTH;
  // The stage's center, in the scene's coordinates (origin at the column's
  // center, y up).
  const cx = width / 2 - (column.left + column.width / 2);
  const cy = -(height / 2 - (column.top + column.height / 2));
  // Seen through the camera, the surface needs to be this much larger than
  // the stage to fill it, plus room for cards curling past the edges.
  const reach = 1 + BACKGROUND_DEPTH;

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
  }, [gl]);

  const surfaceMaterial = useMemo(() => {
    const material = new THREE.ShadowMaterial({ color: SHADOW_COLOR, opacity: 0.42, depthWrite: false });
    // Phones: no shadows below the strip's column, where the text sits.
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, clip);
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", `${STRIP_CLIP_GLSL}\nvoid main() {`)
        .replace("#include <fog_fragment>", "#include <fog_fragment>\n\tgl_FragColor.a *= stripClip();");
    };
    return material;
  }, [clip]);
  useEffect(() => () => surfaceMaterial.dispose(), [surfaceMaterial]);

  useLayoutEffect(() => {
    const halfWidth = (width * reach) / 2 + column.height * 0.2;
    const halfHeight = (height * reach) / 2 + column.height * 0.3;
    const setup = (
      light: THREE.DirectionalLight | null,
      direction: THREE.Vector3,
      mapSize: number,
      radius: number,
      intensity: number,
    ) => {
      if (!light) return;
      const distance = column.height * 4;
      light.target.position.set(cx, cy, -depth);
      light.position.copy(direction).multiplyScalar(distance).add(light.target.position);
      light.target.updateMatrixWorld();
      const cam = light.shadow.camera;
      cam.left = -halfWidth;
      cam.right = halfWidth;
      cam.top = halfHeight;
      cam.bottom = -halfHeight;
      cam.near = distance - column.height * 1.5;
      cam.far = distance + depth + column.height;
      cam.updateProjectionMatrix();
      if (light.shadow.mapSize.x !== mapSize) {
        light.shadow.mapSize.set(mapSize, mapSize);
        light.shadow.map?.dispose();
        light.shadow.map = null;
      }
      light.shadow.radius = radius;
      light.shadow.blurSamples = lite ? 8 : 12;
      light.shadow.intensity = intensity;
      light.shadow.bias = -0.0005;
    };
    // Blur radius is in map texels, so it's scaled with the map to keep the
    // same softness in px on every device.
    setup(keyRef.current, KEY_DIRECTION, lite ? 512 : 1024, lite ? 9 : 18, 1);
    setup(fillRef.current, FILL_DIRECTION, 256, 6, 0.45);
    gl.shadowMap.needsUpdate = true;
  }, [gl, column, width, height, cx, cy, depth, reach, lite]);

  return (
    <>
      {/* The lights only produce shadows: nothing in the scene is lit. */}
      <directionalLight ref={keyRef} castShadow intensity={0} />
      <directionalLight ref={fillRef} castShadow intensity={0} />
      <mesh
        position={[cx, cy, -depth]}
        material={surfaceMaterial}
        receiveShadow
        renderOrder={-0.5}
        frustumCulled={false}
        raycast={() => null}
      >
        <planeGeometry args={[width * reach + column.height, height * reach + column.height * 1.4]} />
      </mesh>
    </>
  );
}
