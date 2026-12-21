"use client";

import { useEffect, useRef, type RefObject } from "react";
import { gsap } from "@/lib/gsap";
import GlassCanvas, { type GlassFrame } from "@/components/ui/GlassCanvas";
import type { RowsGlassState } from "./TypeRows";

// The contact form's glass, drawn in WebGL where the browser can't bend the
// rows behind it itself (see GlassCanvas): the headline rows (TypeRows),
// drawn again through the lens where they are this frame, frosted.
//
// Each line is drawn once, one repeat of it (the line and its asterisk), into
// a strip of a texture; the shader finds the row under a point and repeats
// that strip along it.

// TypeRows renders this many rows.
const ROWS = 9;
// Empty px between the strips, so frosting one never picks up the next.
const STRIP_GAP = 6;

const glsl = `
  uniform sampler2D uRows;
  // The texture's size, in CSS px.
  uniform vec2 uAtlas;
  // The rows' box: left, top, width, height on screen.
  uniform vec4 uStage;
  // Per row, from the box's top: its clipped band (top, height), where its
  // track is (top) and its repeat length;
  uniform vec4 uRowA[${ROWS}];
  // and its track's left (slide included), its strip's top in the texture,
  // its lean (tan) and its track's height.
  uniform vec4 uRowB[${ROWS}];

  vec4 rowsAt(vec2 at) {
    return texture2D(uRows, at / uAtlas);
  }

  vec4 backdropAt(vec2 screen) {
    vec2 s = screen - uStage.xy;
    if (s.x < 0.0 || s.y < 0.0 || s.x > uStage.z || s.y > uStage.w) return vec4(0.0);
    vec4 color = vec4(0.0);
    for (int i = 0; i < ${ROWS}; i++) {
      vec4 a = uRowA[i];
      vec4 b = uRowB[i];
      if (s.y >= a.x && s.y < a.x + a.y) {
        float ty = s.y - a.z;
        if (ty >= 0.0 && ty < b.w) {
          float tx = mod(s.x - b.x - b.z * (ty - b.w * 0.5), a.w);
          vec2 at = vec2(tx, b.y + ty);
          // Frosted: a small blur, about GLASS_BLUR wide.
          float o = GLASS_BLUR * 0.9;
          color = rowsAt(at) * 0.36
            + (rowsAt(at + vec2(o, o)) + rowsAt(at + vec2(-o, o))
              + rowsAt(at + vec2(o, -o)) + rowsAt(at + vec2(-o, -o))) * 0.16;
        }
        break;
      }
    }
    // The rows' faded sides (type-rows-mask).
    float x = s.x / max(uStage.z, 1.0);
    return color * clamp(x / 0.07, 0.0, 1.0) * clamp((1.0 - x) / 0.07, 0.0, 1.0);
  }
`;

interface Atlas {
  canvas: HTMLCanvasElement;
  // Per line: its strip's top, in CSS px.
  stripTop: number[];
  width: number;
  height: number;
  version: number;
}

interface RowLayout {
  wrapper: HTMLElement;
  riser: HTMLElement;
  top: number;
  height: number;
  trackTop: number;
  trackLeft: number;
  trackHeight: number;
}

const lineCount = (state: RowsGlassState) => Math.max(...state.lineOf) + 1;

// One repeat of each line, as TypeRows lays it out, drawn into one canvas.
async function drawAtlas(state: RowsGlassState): Promise<Atlas | null> {
  const style = getComputedStyle(state.root);
  const fontSize = parseFloat(style.fontSize) || 100;
  const font = `900 ${fontSize}px ${style.fontFamily}`;
  const lang = document.documentElement.lang || undefined;

  const lines = Array.from({ length: lineCount(state) }, (_, line) => {
    const track = state.tracks[state.lineOf.indexOf(line)];
    const copy = track?.firstElementChild as HTMLElement | null;
    const text = copy?.firstElementChild as HTMLElement | null;
    const star = copy?.querySelector("svg");
    if (!track || !copy || !text || !star) return null;
    const c = copy.getBoundingClientRect();
    const t = text.getBoundingClientRect();
    const a = star.getBoundingClientRect();
    return {
      text: (text.textContent ?? "").toLocaleUpperCase(lang),
      textLeft: t.left - c.left,
      textTop: t.top - c.top,
      textHeight: text.offsetHeight,
      starLeft: a.left - c.left,
      starTop: a.top - c.top,
      starSize: a.width,
      unit: copy.offsetWidth,
      height: track.offsetHeight,
      color: getComputedStyle(track).color,
      starColor: getComputedStyle(star).color,
    };
  });
  if (lines.some((l) => !l)) return null;

  await document.fonts.load(font, lines.map((l) => l!.text).join(""));

  const width = Math.ceil(Math.max(...lines.map((l) => l!.unit)));
  const stripTop: number[] = [];
  let height = 0;
  for (const l of lines) {
    stripTop.push(height);
    height += Math.ceil(l!.height) + STRIP_GAP;
  }
  const maxSize = 4096;
  const scale = Math.min(window.devicePixelRatio || 1, 2, maxSize / width, maxSize / height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.font = font;
  ctx.textBaseline = "alphabetic";

  lines.forEach((l, i) => {
    if (!l) return;
    ctx.save();
    ctx.translate(0, stripTop[i]);
    // The baseline, as CSS puts it in the line box.
    const m = ctx.measureText(l.text);
    const ascent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
    const descent = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, l.textLeft, l.textTop + (l.textHeight - (ascent + descent)) / 2 + ascent);
    // The asterisk: four strokes through its middle (TypeRows' Asterisk).
    const unit = l.starSize / 24;
    ctx.translate(l.starLeft + l.starSize / 2, l.starTop + l.starSize / 2);
    ctx.strokeStyle = l.starColor;
    ctx.lineWidth = 4.2 * unit;
    ctx.lineCap = "round";
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(0, -10.5 * unit);
      ctx.lineTo(0, 10.5 * unit);
      ctx.stroke();
      ctx.rotate(Math.PI / 4);
    }
    ctx.restore();
  });

  return { canvas, stripTop, width: canvas.width / scale, height: canvas.height / scale, version: state.version };
}

function measureRows(state: RowsGlassState): RowLayout[] {
  return state.tracks.map((track) => {
    const riser = track.parentElement as HTMLElement;
    const wrapper = riser.parentElement as HTMLElement;
    const pad = parseFloat(getComputedStyle(wrapper).paddingTop) || 0;
    return {
      wrapper,
      riser,
      top: wrapper.offsetTop,
      height: wrapper.offsetHeight,
      trackTop: wrapper.offsetTop + pad,
      trackLeft: wrapper.offsetLeft,
      trackHeight: track.offsetHeight,
    };
  });
}

const MILK: [number, number] = [0.8, 0.64];

export default function ContactGlass({ rowsRef }: { rowsRef: RefObject<RowsGlassState | null> }) {
  const atlasRef = useRef<Atlas | null>(null);
  const layoutRef = useRef<RowLayout[]>([]);
  const drawing = useRef(-1);
  const texture = useRef<{ gl: WebGLRenderingContext; tex: WebGLTexture; version: number } | null>(null);
  const rowA = useRef(new Float32Array(ROWS * 4));
  const rowB = useRef(new Float32Array(ROWS * 4));

  useEffect(
    () => () => {
      atlasRef.current = null;
    },
    [],
  );

  const update = ({ u, gl }: GlassFrame) => {
    const state = rowsRef.current;
    if (!state || state.tracks.length !== ROWS) return false;

    // Rows measured again: draw the lines again.
    if (drawing.current !== state.version && atlasRef.current?.version !== state.version) {
      const version = state.version;
      drawing.current = version;
      layoutRef.current = measureRows(state);
      drawAtlas(state)
        .then((atlas) => {
          if (atlas && rowsRef.current?.version === version) atlasRef.current = atlas;
        })
        .catch(() => {});
    }
    const atlas = atlasRef.current;
    if (!atlas) return false;

    if (!texture.current || texture.current.gl !== gl) {
      const tex = gl.createTexture();
      if (!tex) return false;
      texture.current = { gl, tex, version: -1 };
    }
    if (texture.current.version !== atlas.version) {
      gl.bindTexture(gl.TEXTURE_2D, texture.current.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      texture.current.version = atlas.version;
    }

    const stage = state.root.getBoundingClientRect();
    const a = rowA.current;
    const b = rowB.current;
    let key = `${atlas.version}|${stage.left.toFixed(1)},${stage.top.toFixed(1)},${stage.width.toFixed(1)},${stage.height.toFixed(1)}|${state.skew.toFixed(2)}`;
    layoutRef.current.forEach((row, i) => {
      // The rows rise into place as the section comes in.
      const rise = ((gsap.getProperty(row.riser, "yPercent") as number) / 100) * row.trackHeight;
      a.set([row.top, row.height, row.trackTop + rise, state.unit[i] || 1], i * 4);
      const lean = Math.tan((-state.dirs[i] * state.skew * Math.PI) / 180);
      b.set([row.trackLeft + state.x[i], atlas.stripTop[state.lineOf[i]] ?? 0, lean, row.trackHeight], i * 4);
      key += `,${state.x[i].toFixed(2)}:${rise.toFixed(1)}`;
    });
    u.setArray("uRowA", 4, a);
    u.setArray("uRowB", 4, b);
    u.set("uStage", stage.left, stage.top, stage.width, stage.height);
    u.set("uAtlas", atlas.width, atlas.height);
    gl.bindTexture(gl.TEXTURE_2D, texture.current.tex);
    return key;
  };

  return <GlassCanvas glsl={glsl} milk={MILK} update={update} />;
}
