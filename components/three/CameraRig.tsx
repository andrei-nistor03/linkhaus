"use client";

import { useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { scrollState } from "@/lib/scrollState";

const START_Z = 6;
const END_Z = 0.85;
const LOOK_AT = new THREE.Vector3(0, -0.03, 0);

const REFERENCE_ASPECT = 1.6;
const START_VFOV_DEG = 35;
const END_VFOV_DEG = 22;

function vFovForAspect(baseVFovDeg: number, baseAspect: number, aspect: number) {
  if (aspect >= baseAspect) return baseVFovDeg;
  const baseVFovRad = THREE.MathUtils.degToRad(baseVFovDeg);
  const hFovRad = 2 * Math.atan(Math.tan(baseVFovRad / 2) * baseAspect);
  const vFovRad = 2 * Math.atan(Math.tan(hFovRad / 2) / aspect);
  return THREE.MathUtils.radToDeg(vFovRad);
}

function easeInOutCubic(x: number) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

// The hero's canvas runs down to the bottom of the tall screen (lvh), past the
// frame the scene is composed in (Hero's svh box), so nothing gets cut off
// where a phone's toolbar was once it hides on scroll. The camera frames the
// scene for the composed frame only, and the extra strip at the bottom shows
// more of the same view beneath it, rather than everything moving down.
function frameHeight(canvas: HTMLCanvasElement, height: number) {
  const frame = canvas.closest<HTMLElement>("[data-hero-frame]");
  const screen = frame?.parentElement;
  if (!frame || !screen) return height;
  const extra = Math.max(0, screen.offsetHeight - frame.offsetHeight);
  return Math.max(1, height - extra);
}

export default function CameraRig() {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const canvas = useThree((state) => state.gl.domElement);
  const frame = useMemo(() => frameHeight(canvas, size.height), [canvas, size.height]);
  const aspect = size.width / frame;
  const startFov = vFovForAspect(START_VFOV_DEG, REFERENCE_ASPECT, aspect);
  const endFov = vFovForAspect(END_VFOV_DEG, REFERENCE_ASPECT, aspect);

  useFrame((_, delta) => {
    const progress = easeInOutCubic(scrollState.heroProgress);
    const z = THREE.MathUtils.lerp(START_Z, END_Z, progress);
    const fov = THREE.MathUtils.lerp(startFov, endFov, progress);

    const p = scrollState.pointerEased;
    const parallaxX = p.x * 0.35 * (1 - progress * 0.6);
    const parallaxY = -p.y * 0.2 * (1 - progress * 0.6);

    camera.position.x += (parallaxX - camera.position.x) * Math.min(1, delta * 2.5);
    camera.position.y += (parallaxY - camera.position.y) * Math.min(1, delta * 2.5);
    camera.position.z = z;

    camera.lookAt(LOOK_AT);

    const persp = camera as THREE.PerspectiveCamera;
    const view = persp.view;
    const offset = frame < size.height;
    const viewChanged = offset
      ? !view?.enabled || view.fullHeight !== frame || view.height !== size.height || view.width !== size.width
      : !!view?.enabled;
    if (persp.fov !== fov || persp.aspect !== aspect || viewChanged) {
      persp.fov = fov;
      persp.aspect = aspect;
      if (offset) persp.setViewOffset(size.width, frame, 0, 0, size.width, size.height);
      else if (view?.enabled) persp.clearViewOffset();
      persp.updateProjectionMatrix();
    }
  });

  return null;
}
