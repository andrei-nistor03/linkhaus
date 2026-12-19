"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { scrollState } from "@/lib/scrollState";
import { useReducedMotion } from "@/lib/useMediaQuery";
import { applyLens, lensMask } from "./heroLens";
import { HeroFluid } from "./heroFluid";
import { INTRO_COMPLETE_EVENT } from "@/components/layout/Preloader";

// A glass copy of the hero's house, drawn in the same place as the concrete
// one but only where the water has been stirred (heroFluid, heroLens): by the
// mouse, or on phones and tablets by a tide that washes across by itself.
// Its left wall is solid, without the link cut out, and carries the welcome
// line on five rows of equal length, slanting to follow the wall's sloped
// top.

const ROWS = ["WELCOME", "TO THE", "HOUSE OF", "ONLINE", "PRESENCE"];

// The left wall's face, in its own units (from the model).
const LEFT_OUTLINE = [
  [0, 0],
  [1, 0],
  [1, 1.7],
  [0, 1.55],
] as const;
const WALL_WIDTH = 1;
const WALL_LEFT_TOP = 1.55;
const WALL_RIGHT_TOP = 1.7;
const WALL_DEPTH = 0.08;

// Room kept between the text and the wall's edges, and between rows.
const TEXT_MARGIN = 0.08;
const ROW_GAP = 0.035;
// Thunder's cap height, per em.
const CAP_HEIGHT = 0.7;
const TEXT_COLOR = "rgba(13, 13, 13, 0.9)";

// Half-width of the wake the mouse opens in the water, in CSS px. The foamy
// cut (heroLens) eats into its edges, so what shows is ragged and a little
// narrower.
const WAKE_RADIUS = 80;
// The wake narrows to nothing as the hero scrolls away, by this much progress.
const LENS_CLOSE_BY = 0.3;

// Phones and tablets have no hover, so there the water moves by itself: a
// tide. Every few seconds a broad band washes across the whole house, from
// the left, then from the right, uncovering the glass house and the text,
// and recedes into foam (heroFluid's dye fading, heroLens's foamy cut).
// Seconds: from the intro ending to the first tide, between the starts of
// two tides, and how long each takes to cross.
const TIDE_DELAY = 1.2;
const TIDE_PERIOD = 5;
const TIDE_DURATION = 1.8;
// Without the intro's signal (it already went), tides start this long after
// the scene does.
const TIDE_FALLBACK = 8;
// Half-height of the band, in CSS px: enough to cover the house.
const TIDE_RADIUS = 180;
// Where the band crosses, in the canvas's uv (origin bottom left; the house
// sits around the middle): from well left of the house to well right of it.
const TIDE_FROM = 0.12;
const TIDE_TO = 0.88;
// The tide's front for a crossing that's `s` (0–1) of the way over, moving
// right (or left, every other one), with a gentle swell.
function tidePoint(s: number, leftward: boolean) {
  const eased = 0.5 - 0.5 * Math.cos(Math.PI * s);
  const along = leftward ? 1 - eased : eased;
  return {
    x: TIDE_FROM + (TIDE_TO - TIDE_FROM) * along,
    y: 0.5 + 0.03 * Math.sin(along * Math.PI * 2),
  };
}

// Once the mouse has gone, the water keeps moving this long (s) before the
// simulation rests.
const SETTLE_TIME = 3;

function outlineShape(points: readonly (readonly [number, number])[]) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  return shape;
}

// UVs spanning the left wall's bounding box, so a texture drawn over that
// box lands where it was drawn.
function boxUV(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = position.getX(i) / WALL_WIDTH;
    uv[i * 2 + 1] = position.getY(i) / WALL_RIGHT_TOP;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}

// The five rows, drawn over the wall's bounding box. The space between the
// flat bottom and the sloped top is split into five bands; each row sits on
// its band's bottom line, skewed to that line's slope, so the rows fan out
// from level at the bottom to the roof's angle at the top. All rows share a
// height and are stretched (or squeezed) to the same length.
function drawWelcome(family: string) {
  const width = 1024;
  const height = Math.round(width * (WALL_RIGHT_TOP / WALL_WIDTH));
  const k = width / WALL_WIDTH; // px per wall unit, both ways
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  const m = TEXT_MARGIN;
  const textWidth = WALL_WIDTH - m * 2;
  // Band edges as lines y = a + s·x: fraction f of the way from the bottom
  // margin to the top margin.
  const topA = WALL_LEFT_TOP - m;
  const topS = (WALL_RIGHT_TOP - WALL_LEFT_TOP) / WALL_WIDTH;
  const line = (f: number) => ({ a: m + f * (topA - m), s: f * topS });
  const rowHeight = (topA - m) / ROWS.length - ROW_GAP;
  const fontSize = rowHeight / CAP_HEIGHT;

  ctx.fillStyle = TEXT_COLOR;
  ctx.font = `900 ${fontSize * k}px ${family}`;
  ctx.textBaseline = "alphabetic";
  ROWS.forEach((row, i) => {
    // The row's ink, edge to edge (no side bearings), stretched to the
    // text width.
    const metrics = ctx.measureText(row);
    const inkLeft = metrics.actualBoundingBoxLeft;
    const inkWidth = metrics.actualBoundingBoxRight + inkLeft;
    const stretch = (textWidth * k) / inkWidth;
    const base = line((ROWS.length - 1 - i) / ROWS.length);
    const baseline = base.a + ROW_GAP / 2 + base.s * m;
    // Canvas y runs down, so the upward slope is a negative vertical skew;
    // it applies to the stretched width.
    ctx.setTransform(stretch, -base.s * stretch, 0, 1, m * k, height - baseline * k);
    ctx.fillText(row, inkLeft, 0);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function useWelcomeTexture() {
  const [texture, setTexture] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    let cancelled = false;
    let made: THREE.CanvasTexture | null = null;
    // next/font gives the face a generated family name; the page exposes it
    // as --font-thunder.
    const family =
      getComputedStyle(document.documentElement).getPropertyValue("--font-thunder").trim() ||
      "sans-serif";
    document.fonts
      .load(`900 100px ${family}`, ROWS.join(""))
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        made = drawWelcome(family);
        setTexture(made);
      });
    return () => {
      cancelled = true;
      made?.dispose();
    };
  }, []);
  return texture;
}

// Light: phones and tablets, which also go without the scene's environment
// lighting, so the costly thin-film iridescence would add little but work.
function makeGlass(light: boolean) {
  const material = new THREE.MeshPhysicalMaterial({
    color: "#f4f6ff",
    metalness: 0,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    iridescence: light ? 0 : 0.35,
    iridescenceIOR: 1.3,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  // Glass brightens and thickens where it's seen edge-on (Fresnel), which is
  // what makes the slabs' sides and silhouettes read as glass.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `float glassFacing = abs(dot(normal, normalize(vViewPosition)));
  float glassFresnel = pow(1.0 - glassFacing, 3.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), glassFresnel * 0.7);
  gl_FragColor.a = max(gl_FragColor.a, glassFresnel * 0.85);
  #include <dithering_fragment>`,
    );
  };
  applyLens(material, "show", true);
  return material;
}

// Crisp bright lines along the slabs' edges.
function makeEdges() {
  const material = new THREE.LineBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  applyLens(material, "show");
  return material;
}

export default function GlassHouse({
  wallLeft,
  wallRight,
  driver,
}: {
  // The concrete walls, for their transforms (and the right wall's shape).
  wallLeft: THREE.Mesh;
  wallRight: THREE.Mesh;
  // What stirs the water: the mouse, or (phones, tablets) the tide.
  driver: "pointer" | "tide";
}) {
  const group = useRef<THREE.Group>(null);
  const gl = useThree((state) => state.gl);
  const size = useThree((state) => state.size);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const reducedMotion = useReducedMotion();
  const light = driver === "tide";

  const glass = useMemo(() => makeGlass(light), [light]);
  useEffect(() => () => glass.dispose(), [glass]);
  const edges = useMemo(makeEdges, []);
  useEffect(() => () => edges.dispose(), [edges]);

  const leftGeometry = useMemo(() => {
    const geometry = new THREE.ExtrudeGeometry(outlineShape(LEFT_OUTLINE), {
      depth: WALL_DEPTH,
      bevelEnabled: false,
    });
    geometry.translate(0, 0, -WALL_DEPTH);
    return geometry;
  }, []);
  useEffect(() => () => leftGeometry.dispose(), [leftGeometry]);

  const edgeGeometries = useMemo(
    () => [new THREE.EdgesGeometry(leftGeometry, 20), new THREE.EdgesGeometry(wallRight.geometry, 20)],
    [leftGeometry, wallRight],
  );
  useEffect(() => () => edgeGeometries.forEach((g) => g.dispose()), [edgeGeometries]);

  // Just in front of the wall's face, so it never fights the glass.
  const textGeometry = useMemo(() => {
    const geometry = boxUV(new THREE.ShapeGeometry(outlineShape(LEFT_OUTLINE)));
    geometry.translate(0, 0, 0.002);
    return geometry;
  }, []);
  useEffect(() => () => textGeometry.dispose(), [textGeometry]);

  const welcome = useWelcomeTexture();
  const textMaterial = useMemo(() => {
    if (!welcome) return null;
    const material = new THREE.MeshBasicMaterial({
      map: welcome,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    applyLens(material, "show");
    return material;
  }, [welcome]);
  useEffect(() => () => textMaterial?.dispose(), [textMaterial]);

  // The water.
  const fluid = useMemo(() => new HeroFluid(gl, light), [gl, light]);
  useEffect(() => {
    lensMask.uLensMask.value = fluid.mask;
    return () => {
      lensMask.uLensMask.value = null;
      fluid.dispose();
    };
  }, [fluid]);
  useEffect(() => {
    fluid.setSize(size.width, size.height);
  }, [fluid, size.width, size.height]);

  // The glass house is hidden until the first stir, so its shaders (and the
  // water's) would otherwise compile right then and stall that frame. Warm
  // them up front, in the background where the browser can.
  useEffect(() => {
    if (!textMaterial || !group.current) return;
    fluid.warmUp();
    gl.compileAsync(group.current, camera, scene).catch(() => undefined);
  }, [fluid, textMaterial, gl, camera, scene]);

  // Pointer, in client px, and whether it's over the page at all.
  const pointer = useRef({ x: 0, y: 0, active: false });
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      pointer.current.x = e.clientX;
      pointer.current.y = e.clientY;
      pointer.current.active = true;
    };
    const onOut = (e: MouseEvent) => {
      if (!e.relatedTarget) pointer.current.active = false;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseout", onOut);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseout", onOut);
    };
  }, []);

  // When the tides start (scene clock, seconds): once the intro has ended.
  const tideStart = useRef<number | null>(null);
  const clock = useThree((state) => state.clock);
  useEffect(() => {
    if (driver !== "tide") return;
    const begin = () => {
      if (tideStart.current === null) tideStart.current = clock.elapsedTime + TIDE_DELAY;
    };
    window.addEventListener(INTRO_COMPLETE_EVENT, begin, { once: true });
    const fallback = window.setTimeout(begin, TIDE_FALLBACK * 1000);
    return () => {
      window.removeEventListener(INTRO_COMPLETE_EVENT, begin);
      window.clearTimeout(fallback);
    };
  }, [driver, clock]);

  const last = useRef({ x: 0, y: 0, idle: SETTLE_TIME, primed: false });
  const bufferSize = useMemo(() => new THREE.Vector2(), []);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 1 / 30);
    const p = pointer.current;
    const l = last.current;
    const progress = scrollState.heroProgress;
    const tide = driver === "tide";

    // The stirrer: the mouse, or the tide's front. In the canvas's uv,
    // origin bottom left.
    let x = 0;
    let y = 0;
    let over = false;
    if (tide) {
      // None for anyone who's asked for less motion: it would move on its own.
      const start = tideStart.current;
      const t = start === null || reducedMotion ? -1 : state.clock.elapsedTime - start;
      if (t >= 0) {
        // Between crossings the front rests where it stopped (each crossing
        // starts where the last one ended), so the water stays live and
        // each tide recedes at its own pace instead of draining away.
        const cycle = Math.floor(t / TIDE_PERIOD);
        const phase = t - cycle * TIDE_PERIOD;
        over = true;
        ({ x, y } = tidePoint(Math.min(1, phase / TIDE_DURATION), cycle % 2 === 1));
      }
    } else if (p.active) {
      // Only read the canvas's box while the mouse is on the page: it's a
      // layout read, best not done every frame for nothing.
      const rect = gl.domElement.getBoundingClientRect();
      x = (p.x - rect.left) / Math.max(1, rect.width);
      y = 1 - (p.y - rect.top) / Math.max(1, rect.height);
      over = p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom;
    }
    l.idle = over ? 0 : l.idle + dt;
    const stirring = l.idle < SETTLE_TIME;
    if (group.current) group.current.visible = stirring;
    if (!stirring) {
      l.primed = false;
      return;
    }

    // The first touch only marks where the stirrer is, so it doesn't fling
    // the water across from wherever it last was.
    const dx = l.primed ? x - l.x : 0;
    const dy = l.primed ? y - l.y : 0;
    l.x = x;
    l.y = y;
    l.primed = over;

    const radius = (tide ? TIDE_RADIUS : WAKE_RADIUS) / Math.max(1, state.size.height);
    const strength = 1 - THREE.MathUtils.smoothstep(progress, 0, LENS_CLOSE_BY);
    fluid.step(dt, {
      x,
      y,
      dx,
      dy,
      active: over,
      radius,
      strength,
      still: reducedMotion,
    });
    lensMask.uLensMask.value = fluid.mask;
    // The foam holds still for anyone who's asked for less motion.
    if (!reducedMotion) lensMask.uLensTime.value = state.clock.elapsedTime;
    lensMask.uLensPixelRatio.value = gl.getPixelRatio();
    gl.getDrawingBufferSize(bufferSize);
    lensMask.uLensResolution.value.copy(bufferSize);
  });

  return (
    <group ref={group} visible={false}>
      <mesh
        geometry={leftGeometry}
        material={glass}
        position={wallLeft.position}
        quaternion={wallLeft.quaternion}
        scale={wallLeft.scale}
        renderOrder={1}
        raycast={() => null}
      >
        <lineSegments geometry={edgeGeometries[0]} material={edges} renderOrder={3} raycast={() => null} />
        {textMaterial && (
          <mesh geometry={textGeometry} material={textMaterial} renderOrder={2} raycast={() => null} />
        )}
      </mesh>
      <mesh
        geometry={wallRight.geometry}
        material={glass}
        position={wallRight.position}
        quaternion={wallRight.quaternion}
        scale={wallRight.scale}
        renderOrder={1}
        raycast={() => null}
      >
        <lineSegments geometry={edgeGeometries[1]} material={edges} renderOrder={3} raycast={() => null} />
      </mesh>
    </group>
  );
}
