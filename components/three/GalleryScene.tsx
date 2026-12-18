"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import ProjectCard from "./ProjectCard";
import ContourField from "./ContourField";
import CardShadows from "./CardShadows";
import { createStripClip, type StripClipUniforms } from "./stripClip";
import { PROJECT_META } from "@/components/projects/projectsData";
import { useIsTouch, useMediaQuery, useReducedMotion } from "@/lib/useMediaQuery";
import { CAMERA_DISTANCE, cardMetrics } from "@/lib/galleryLayout";
import { galleryState } from "@/lib/galleryState";
import { useInView } from "@/lib/useInView";

// The cards' column, in CSS pixels relative to the stage the canvas fills.
export interface ColumnRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Places the camera so one world unit on the z = 0 plane is one CSS pixel,
// which is what lets the flat middle of the strip scroll exactly with the
// page. The world's origin is the column's center, and the view is the
// matching window of a larger frame centered there, so the curve recedes
// towards the column rather than towards the middle of the screen.
function PixelCamera({ column, clip }: { column: ColumnRect; clip: StripClipUniforms }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const { width, height } = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  const cx = column.left + column.width / 2;
  const cy = column.top + column.height / 2;
  const fullWidth = 2 * Math.max(cx, width - cx);
  const fullHeight = 2 * Math.max(cy, height - cy);

  useLayoutEffect(() => {
    const distance = column.height * CAMERA_DISTANCE;
    // Kept out of R3F's hands: it would reset the aspect on every resize.
    (camera as THREE.PerspectiveCamera & { manual?: boolean }).manual = true;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(fullHeight / 2 / distance));
    camera.aspect = fullWidth / fullHeight;
    camera.position.set(0, 0, distance);
    camera.near = distance * 0.1;
    camera.far = distance * 8;
    camera.updateProjectionMatrix();

    const below = height - (column.top + column.height);
    clip.uClipY.value = below < 1 ? -1e5 : below * dpr;
    clip.uClipFade.value = 56 * dpr;
  }, [camera, column, width, height, fullWidth, fullHeight, dpr, clip]);

  useFrame(() => {
    // Once the stage unsticks, the view follows the page, so the last card
    // still bends at the screen's own edge rather than the canvas's.
    const { scroll, scrollRange } = galleryState;
    const shift = Math.max(0, scroll - scrollRange);
    camera.setViewOffset(fullWidth, fullHeight, fullWidth / 2 - cx, fullHeight / 2 - cy - shift, width, height);
  });

  return null;
}

function Strip({ column, clip }: { column: ColumnRect; clip: StripClipUniforms }) {
  const metrics = useMemo(() => cardMetrics(column.width, column.height), [column]);
  const isTouch = useIsTouch();
  const reducedMotion = useReducedMotion();
  // Phones get the lighter video files; tablets' cards are big enough to
  // need the full ones.
  const mobileMedia = useMediaQuery("(max-width: 639px)");
  // Cards slide under a resting cursor as the page scrolls; without this the
  // hover would only catch up on the next mouse move.
  const lastScroll = useRef(0);
  useFrame(({ events }) => {
    const { scroll, scrollRange } = galleryState;
    if (isTouch || scroll === lastScroll.current) return;
    lastScroll.current = scroll;
    // Only while the canvas is stuck: once it moves, the last pointer position
    // it saw no longer matches where the cursor is over it.
    if (scroll < 0 || scroll > scrollRange) return;
    events.update?.();
  });

  return (
    <>
      <ContourField textEdge={column.left} reducedMotion={reducedMotion} />
      <CardShadows column={column} lite={isTouch} clip={clip} />
      {PROJECT_META.map((project, i) => (
        <ProjectCard
          key={project.index}
          project={project}
          index={i}
          metrics={metrics}
          columnHeight={column.height}
          clip={clip}
          mobileMedia={mobileMedia}
          isTouch={isTouch}
          reducedMotion={reducedMotion}
        />
      ))}
    </>
  );
}

export default function GalleryScene({ column }: { column: ColumnRect }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inView = useInView(canvasRef);
  const clip = useMemo(createStripClip, []);

  return (
    <Canvas
      ref={canvasRef}
      frameloop={inView ? "always" : "demand"}
      dpr={[1, 2]}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      shadows="variance"
      className="!absolute inset-0"
    >
      <PixelCamera column={column} clip={clip} />
      <Strip column={column} clip={clip} />
    </Canvas>
  );
}
