"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { galleryState } from "@/lib/galleryState";
import { setCursorOverride } from "@/lib/cursorState";
import {
  bendStrip,
  cardOffset,
  type BendPoint,
  type CardMetrics,
} from "@/lib/galleryLayout";
import type { ProjectMeta } from "@/components/projects/projectsData";
import { createProjectCardMaterial } from "./ProjectCardMaterial";
import type { StripClipUniforms } from "./stripClip";

interface ProjectCardProps {
  project: ProjectMeta;
  index: number;
  metrics: CardMetrics;
  columnHeight: number;
  clip: StripClipUniforms;
  // Phones get the lighter thumbnail and video.
  mobileMedia: boolean;
  isTouch: boolean;
  reducedMotion: boolean;
}

// Enough rows for the curve to read as smooth.
const ROWS = 40;
const CORNER_RADIUS = 0.017;
// How far a hovered card lifts towards the viewer, as a fraction of the
// column height. Its real shadow (see CardShadows) slides away accordingly.
const HOVER_LIFT = 0.045;
// Widest card, in device pixels, that still gets the 720p video (1280px
// wide): a little upscaling of a moving screen recording doesn't show.
const MEDIUM_VIDEO_MAX_PX = 1400;

const bendPoint: BendPoint = { y: 0, z: 0, amount: 0 };

function prefersSaveData() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return connection?.saveData === true;
}

export default function ProjectCard({
  project,
  index,
  metrics,
  columnHeight,
  clip,
  mobileMedia,
  isTouch,
  reducedMotion,
}: ProjectCardProps) {
  const gl = useThree((s) => s.gl);
  const dpr = useThree((s) => s.viewport.dpr);
  const thumbnail = (mobileMedia && project.thumbnailMobile) || project.thumbnail;
  // Phones: the 480p file. Elsewhere, by how many device pixels the card
  // actually spans: 720p covers most laptops and tablets, and only large or
  // high-density screens need the 1080p one.
  const video =
    (mobileMedia && project.videoMobile) ||
    (metrics.width * dpr <= MEDIUM_VIDEO_MAX_PX && project.videoMedium) ||
    project.video;

  const material = useMemo(
    () => createProjectCardMaterial(project.accent, clip),
    [project.accent, clip],
  );
  useEffect(() => () => material.dispose(), [material]);

  const geometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(metrics.width, metrics.height, 1, ROWS);
    const count = geo.attributes.position.count;
    geo.setAttribute("aBend", new THREE.BufferAttribute(new Float32Array(count), 1));
    return geo;
  }, [metrics]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Forces a re-bend when the geometry, column or motion preference changes.
  const lastOffset = useRef<number | null>(null);
  useEffect(() => {
    lastOffset.current = null;
    material.uniforms.uSize.value.set(metrics.width, metrics.height);
    material.uniforms.uRadius.value = metrics.width * CORNER_RADIUS;
  }, [geometry, material, metrics, columnHeight, reducedMotion]);

  const meshRef = useRef<THREE.Mesh>(null);
  const imageLoaded = useRef(false);
  const videoEl = useRef<HTMLVideoElement | null>(null);
  const videoTexture = useRef<THREE.VideoTexture | null>(null);
  const playing = useRef(false);
  const frameReady = useRef(false);
  const canvasVisible = useRef(false);

  useEffect(() => {
    if (!thumbnail) return;
    let cancelled = false;
    let texture: THREE.Texture | null = null;
    new THREE.TextureLoader().load(thumbnail, (tex) => {
      if (cancelled) {
        tex.dispose();
        return;
      }
      texture = tex;
      // Keeps the image crisp where the card curves away.
      tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
      const img = tex.image as HTMLImageElement;
      material.uniforms.uImage.value = tex;
      material.uniforms.uImageAspect.value = img.width / img.height;
      imageLoaded.current = true;
    });
    return () => {
      cancelled = true;
      texture?.dispose();
      imageLoaded.current = false;
    };
  }, [thumbnail, material, gl]);

  // Fully unloads the video (decoder, buffers, GPU texture). ensureVideo
  // recreates it the next time it's needed.
  const releaseVideo = () => {
    const el = videoEl.current;
    if (el) {
      el.pause();
      el.removeAttribute("src");
      el.load();
    }
    videoTexture.current?.dispose();
    videoEl.current = null;
    videoTexture.current = null;
    material.uniforms.uVideo.value = null;
    material.uniforms.uVideoMix.value = 0;
    playing.current = false;
    frameReady.current = false;
  };

  // Playback waits for the canvas to actually be in view. Once it leaves, the
  // scene stops rendering (so useFrame can't pause anything) and the video is
  // released here instead, so it doesn't hold memory for the rest of the visit.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      canvasVisible.current = entry.isIntersecting;
      if (!entry.isIntersecting) releaseVideo();
    });
    observer.observe(gl.domElement);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => releaseVideo, [video]);

  // Reduced motion and data-saver users get the thumbnail, and the video only
  // when they ask for it by hovering.
  const autoplay = useMemo(() => !reducedMotion && !prefersSaveData(), [reducedMotion]);

  const ensureVideo = () => {
    if (videoEl.current || !video) return;
    const el = document.createElement("video");
    el.src = video;
    el.muted = true;
    el.loop = true;
    el.playsInline = true;
    el.preload = "auto";
    el.disablePictureInPicture = true;
    el.addEventListener("loadedmetadata", () => {
      if (el.videoWidth && el.videoHeight) {
        material.uniforms.uVideoAspect.value = el.videoWidth / el.videoHeight;
      }
    });
    el.addEventListener("playing", () => {
      frameReady.current = true;
    });
    el.addEventListener("pause", () => {
      frameReady.current = false;
    });
    const tex = new THREE.VideoTexture(el);
    videoEl.current = el;
    videoTexture.current = tex;
    material.uniforms.uVideo.value = tex;
  };

  // The bend is applied on the CPU (a few dozen vertices per card) so pointer
  // raycasts hit the card where it's actually drawn.
  const bendSheet = (sheet: THREE.BufferGeometry, height: number, offset: number) => {
    const position = sheet.attributes.position as THREE.BufferAttribute;
    const bend = sheet.attributes.aBend as THREE.BufferAttribute;
    for (let row = 0; row <= ROWS; row++) {
      const s = height / 2 - (row / ROWS) * height - offset;
      if (reducedMotion) {
        bendPoint.y = s;
        bendPoint.z = 0;
        bendPoint.amount = 0;
      } else {
        bendStrip(s, columnHeight, bendPoint);
      }
      for (let v = row * 2; v < row * 2 + 2; v++) {
        position.setY(v, bendPoint.y);
        position.setZ(v, bendPoint.z);
        bend.setX(v, bendPoint.amount);
      }
    }
    position.needsUpdate = true;
    bend.needsUpdate = true;
    sheet.computeBoundingSphere();
  };
  const bendTo = (offset: number) => {
    bendSheet(geometry, metrics.height, offset);
    // Shadows are only redrawn when something that casts them has moved.
    gl.shadowMap.needsUpdate = true;
  };

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30);
    const u = material.uniforms;

    // While the stage is still arriving, the strip waits in its first position.
    const scroll = Math.max(0, galleryState.scroll);
    const offset = cardOffset(index, scroll, galleryState.scrollRange, metrics.pitch);
    if (offset !== lastOffset.current) {
      lastOffset.current = offset;
      bendTo(offset);
    }

    const hovered = galleryState.hoveredIndex === index;
    const hoverTarget = hovered && !reducedMotion ? 1 : 0;
    u.uHover.value += (hoverTarget - u.uHover.value) * Math.min(1, delta * 6);
    const mesh = meshRef.current;
    const lift = u.uHover.value * HOVER_LIFT * columnHeight;
    if (mesh && Math.abs(mesh.position.z - lift) > 0.01) {
      mesh.position.z = lift;
      gl.shadowMap.needsUpdate = true;
    }
    u.uImageReady.value += ((imageLoaded.current ? 1 : 0) - u.uImageReady.value) * Math.min(1, delta * 5);

    if (!video || !canvasVisible.current) return;
    // Only the card closest to the center plays, so there's never more than
    // one video running.
    const shouldPlay = autoplay ? galleryState.activeIndex === index : hovered;
    // A card more than one away from the active one won't play again soon:
    // free its decoder and buffers now, rather than when the whole canvas
    // leaves, so a fast scroll never holds every video at once. The
    // neighbours keep theirs, so scrolling back by one resumes instantly.
    if (
      !shouldPlay &&
      videoEl.current &&
      Math.abs(galleryState.activeIndex - index) > 1 &&
      u.uVideoMix.value < 0.01
    ) {
      releaseVideo();
      return;
    }
    if (shouldPlay) ensureVideo();

    const el = videoEl.current;
    if (el && shouldPlay !== playing.current) {
      playing.current = shouldPlay;
      if (shouldPlay) {
        // If the browser refuses playback, the thumbnail simply stays up
        // (the crossfade waits for a real "playing" event).
        el.play().catch(() => {});
      } else {
        el.pause();
      }
    }

    const mixTarget = playing.current && frameReady.current ? 1 : 0;
    u.uVideoMix.value += (mixTarget - u.uVideoMix.value) * Math.min(1, delta * 6);
  });

  const clearHover = () => {
    if (galleryState.hoveredIndex !== index) return;
    galleryState.hoveredIndex = -1;
    setCursorOverride(null);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => clearHover, []);

  // Hover is desktop-only: on touch devices only scrolling moves anything.
  const hoverHandlers = isTouch
    ? undefined
    : {
        onPointerOver: () => {
          galleryState.hoveredIndex = index;
          setCursorOverride(project.url ? "project" : null);
        },
        onPointerOut: clearHover,
      };

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      castShadow
      material={material}
      frustumCulled={false}
      onClick={
        project.url ? () => window.open(project.url, "_blank", "noopener,noreferrer") : undefined
      }
      {...hoverHandlers}
    />
  );
}
