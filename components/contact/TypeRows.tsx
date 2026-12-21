"use client";

import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { gsap, registerGsap } from "@/lib/gsap";

// Contact's backdrop: the headline itself, one oversized Thunder row per
// line, drifting sideways in alternating directions behind the glass form.
// The middle row is violet, so the form's lens has colour to bend.
//
// Scrolling, in either direction, throws the rows harder along the way they
// already move: the boost builds quickly and glides off slowly, and the rows
// never reverse, so there's nothing to brake. On fine pointers the extra
// speed also leans the rows into their motion and swings the letters toward
// Thunder's high-contrast form; hovering Send swings them all the way. At
// rest they settle back to CNTR 0.
// The form feeds the rows too: focusing a field throws them forward with a
// flash of contrast, every keystroke adds a small throw, and while a field
// has focus the letters hold a little contrast, as if listening.
// Touch devices get the drift and the throws only: no skew, no contrast
// changes. Reduced motion: still rows.
//
// Each row's position is kept as a fraction of its repeat length, and the
// repeat length at any contrast is interpolated from two widths measured once
// (CNTR 0 and 100), so contrast changes never force a layout read mid-frame
// or make the wrap jump.

// Rows rendered, cycling through the lines with the middle line on the
// centre row. The stack is centred and clipped by the stage, so each screen
// shows as many as fit: three on desktop, more on phones and tablets, where
// the wall carries on above and below the form. Odd, so there's a centre row.
const ROWS = 9;
const CENTER = Math.floor(ROWS / 2);

// Copies of each line per row, before the rows are measured. Once they are,
// each row gets just enough to cover the stage while sliding by one repeat
// (usually two or three): every copy widens the row's GPU layer, and with
// a fixed eight, a phone at 3x held several thousand px of layer per row.
const INITIAL_COPIES = 4;
const MAX_COPIES = 12;
// Drift speed, in row-heights (em) per second.
const DRIFT_EM = 0.32;
// Extra row speed per px/s of scroll speed (either direction).
const SCROLL_THROW = 0.75;
// How fast the throw builds up and glides off (per second, exponential).
const THROW_ATTACK = 9;
const THROW_RELEASE = 1.8;
// Scroll speed smoothing (per second), so single wheel ticks don't spike.
const SCROLL_SMOOTH = 14;
// Extra row speed (px/s) per unit of impulse from the form (focusing a field
// sends 1, a keystroke less), the cap on the total throw, and the contrast
// flash per unit, which fades at FLASH_FADE per second.
const KICK_SPEED = 750;
const MAX_EXTRA = 2200;
const KICK_CNTR = 70;
const FLASH_FADE = 2.2;
// Contrast held while a field has focus.
const FOCUS_CNTR = 30;
// Lean, in degrees per px/s of extra row speed, and its cap.
const SKEW_PER_SPEED = 0.006;
const SKEW_MAX = 8;
// Extra row speed (px/s) that reaches full contrast.
const CNTR_FULL_SPEED = 1500;

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Where the rows are, for the form's WebGL glass (ContactGlass), which
 *  draws them again behind the form. */
export interface RowsGlassState {
  root: HTMLElement;
  tracks: HTMLElement[];
  // Which line each row shows.
  lineOf: number[];
  // Each row's slide (px) and repeat length (px) right now, and the lean.
  x: number[];
  unit: number[];
  dirs: number[];
  skew: number;
  // Goes up whenever the rows are measured again.
  version: number;
}

interface TypeRowsProps {
  lines: string[];
  /** Send is hovered (fine pointers): full contrast. */
  hoverRef: RefObject<boolean>;
  /** A form field has focus: the letters hold a little contrast. */
  focusRef: RefObject<boolean>;
  /** Impulses from the form (focus, keystrokes), added up until the next
   *  frame consumes them. */
  impulseRef: RefObject<number>;
  reducedMotion: boolean;
  isTouch: boolean;
  glassRef?: MutableRefObject<RowsGlassState | null>;
}

export default function TypeRows({
  lines,
  hoverRef,
  focusRef,
  impulseRef,
  reducedMotion,
  isTouch,
  glassRef,
}: TypeRowsProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const middle = Math.floor(lines.length / 2);
  const n = lines.length;
  // Which line each row shows: the centre row gets the middle line.
  const lineOf = (i: number) => (((i - CENTER + middle) % n) + n) % n;
  const [copies, setCopies] = useState<number[]>(() => Array(ROWS).fill(INITIAL_COPIES));

  useEffect(() => {
    registerGsap();
    const root = rootRef.current;
    const tracks = trackRefs.current.slice(0, ROWS).filter((t): t is HTMLDivElement => t != null);
    if (!root || tracks.length === 0) return;

    // The centre row runs right, its neighbours left, and so on outwards.
    const dirs = tracks.map((_, i) => ((i - CENTER) % 2 === 0 ? 1 : -1));
    // Position of each row, in repeats; staggered so the seams don't line up.
    const phases = tracks.map((_, i) => (i * 0.37) % 1);
    const fine = !isTouch;
    let units0 = tracks.map(() => 1);
    let units100 = units0;
    let fontPx = 100;
    let appliedCntr = 0;
    let visible = tracks.map(() => true);

    const widths = () => tracks.map((t) => (t.firstElementChild as HTMLElement | null)?.offsetWidth || 1);
    const measure = () => {
      const current = root.style.fontVariationSettings;
      root.style.fontVariationSettings = "'wght' 900, 'CNTR' 0";
      units0 = widths();
      if (fine) {
        root.style.fontVariationSettings = "'wght' 900, 'CNTR' 100";
        units100 = widths();
      } else {
        units100 = units0;
      }
      root.style.fontVariationSettings = current;
      fontPx = parseFloat(getComputedStyle(root).fontSize) || 100;

      // A row slides by up to one repeat, so it needs the stage's width plus
      // one repeat, at the narrower of its two contrast widths, plus one
      // spare for the lean.
      const stageWidth = root.clientWidth;
      const needed = tracks.map((_, i) =>
        Math.min(MAX_COPIES, Math.ceil(stageWidth / Math.max(1, Math.min(units0[i], units100[i]))) + 2),
      );
      setCopies((prev) => (prev.every((c, i) => c === (needed[i] ?? c)) ? prev : prev.map((c, i) => needed[i] ?? c)));

      // Rows the stage clips away entirely (desktop shows three of nine)
      // aren't moved and get no GPU layer of their own.
      const stageHeight = root.clientHeight;
      visible = tracks.map((t) => {
        const row = t.parentElement?.parentElement;
        if (!row) return true;
        return row.offsetTop < stageHeight && row.offsetTop + row.offsetHeight > 0;
      });
      if (!reducedMotion) {
        tracks.forEach((t, i) => {
          t.style.willChange = visible[i] ? "transform" : "";
        });
      }
    };
    const unitAt = (i: number) => units0[i] + (units100[i] - units0[i]) * (appliedCntr / 100);

    const glass: RowsGlassState = {
      root,
      tracks,
      lineOf: tracks.map((_, i) => lineOf(i)),
      x: tracks.map(() => 0),
      unit: tracks.map(() => 1),
      dirs,
      skew: 0,
      version: 0,
    };
    if (glassRef) glassRef.current = glass;

    let skew = 0;
    const place = () => {
      tracks.forEach((t, i) => {
        if (!visible[i]) return;
        const frac = phases[i] - Math.floor(phases[i]);
        const x = -frac * unitAt(i);
        glass.x[i] = x;
        glass.unit[i] = unitAt(i);
        const lean = skew ? ` skewX(${(-dirs[i] * skew).toFixed(2)}deg)` : "";
        t.style.transform = `translate3d(${x.toFixed(2)}px,0,0)${lean}`;
      });
      glass.skew = skew;
    };

    measure();
    place();

    const onResize = () => {
      measure();
      place();
      glass.version++;
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(root);
    document.fonts?.ready.then(onResize);

    if (reducedMotion) {
      return () => {
        if (glassRef?.current === glass) glassRef.current = null;
        resizeObserver.disconnect();
      };
    }

    let lastY = window.scrollY;
    let scrollSpeed = 0; // px/s, unsigned, smoothed
    let flash = 0;
    let velocity = DRIFT_EM * fontPx; // px/s along each row's direction
    let cntr = 0;

    const tick = (_time: number, deltaMs: number) => {
      const dt = Math.min(deltaMs, 64) / 1000;
      if (dt <= 0) return;
      const y = window.scrollY;
      const instant = Math.abs(y - lastY) / dt;
      lastY = y;
      scrollSpeed += (instant - scrollSpeed) * ease(SCROLL_SMOOTH, dt);
      if (scrollSpeed < 1) scrollSpeed = 0;

      const base = DRIFT_EM * fontPx;
      const target = base + scrollSpeed * SCROLL_THROW;
      velocity += (target - velocity) * ease(target > velocity ? THROW_ATTACK : THROW_RELEASE, dt);

      // Impulses from the form land at once (they're the "hit"), then glide
      // off with the same release as a scroll throw.
      const impulse = impulseRef.current;
      if (impulse > 0) {
        impulseRef.current = 0;
        velocity = Math.min(base + MAX_EXTRA, velocity + impulse * KICK_SPEED);
        flash = Math.min(100, flash + impulse * KICK_CNTR);
      }
      flash *= 1 - ease(FLASH_FADE, dt);

      tracks.forEach((_, i) => {
        phases[i] += (dirs[i] * velocity * dt) / unitAt(i);
      });

      if (fine) {
        const extra = Math.max(0, velocity - base);
        const skewTarget = Math.min(SKEW_MAX, extra * SKEW_PER_SPEED);
        skew += (skewTarget - skew) * ease(8, dt);
        if (skew < 0.02) skew = 0;

        const hovering = hoverRef.current;
        const cntrTarget = hovering
          ? 100
          : Math.min(100, Math.max((extra / CNTR_FULL_SPEED) * 100, flash, focusRef.current ? FOCUS_CNTR : 0));
        cntr += (cntrTarget - cntr) * ease(hovering || flash > cntr ? 6 : 3.5, dt);
        if (Math.abs(cntrTarget - cntr) < 0.25) cntr = cntrTarget;
        // Applied in half steps: each change re-rasterises the rows.
        const stepped = Math.round(cntr * 2) / 2;
        if (stepped !== appliedCntr) {
          appliedCntr = stepped;
          root.style.fontVariationSettings = appliedCntr > 0 ? `'wght' 900, 'CNTR' ${appliedCntr}` : "";
        }
      }
      place();
    };

    let running = false;
    const start = () => {
      if (running) return;
      running = true;
      lastY = window.scrollY;
      // First on the ticker: the form's glass draws the rows where they are
      // this frame.
      gsap.ticker.add(tick, false, true);
    };
    const stop = () => {
      if (!running) return;
      running = false;
      gsap.ticker.remove(tick);
    };
    const visibility = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()), {
      rootMargin: "10% 0px",
    });
    visibility.observe(root);

    return () => {
      if (glassRef?.current === glass) glassRef.current = null;
      stop();
      visibility.disconnect();
      resizeObserver.disconnect();
      root.style.fontVariationSettings = "";
      tracks.forEach((t) => {
        t.style.transform = "";
        t.style.willChange = "";
      });
    };
  }, [lines, reducedMotion, isTouch, hoverRef, focusRef, impulseRef, glassRef]);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="type-rows-mask pointer-events-none absolute inset-0 flex select-none flex-col justify-center overflow-hidden font-display font-black uppercase leading-[0.86] [font-size:var(--row)] [font-variation-settings:'wght'_900,'CNTR'_0]"
    >
      {Array.from({ length: ROWS }, (_, i) => {
        const line = lines[lineOf(i)];
        const accent = lineOf(i) === middle;
        return (
          // Top padding widens the mask upward so accents and diacritics
          // aren't clipped while the row rises in.
          <div key={i} className="shrink-0 overflow-hidden pt-[0.14em]">
            <div data-row-riser style={{ willChange: "transform" }}>
              <div
                ref={(el) => {
                  trackRefs.current[i] = el;
                }}
                // will-change is set by the effect, on visible rows only.
                className={`flex w-max whitespace-nowrap ${accent ? "text-accent-violet" : "text-ink"}`}
              >
                {Array.from({ length: copies[i] }, (_, k) => (
                  <span key={k} className="flex shrink-0 items-center">
                    <span>{line}</span>
                    <Asterisk className={`mx-[0.3em] h-[0.3em] w-[0.3em] shrink-0 ${accent ? "text-ink" : "text-accent-violet"}`} />
                  </span>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Asterisk({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      {[0, 45, 90, 135].map((deg) => (
        <line
          key={deg}
          x1="12"
          y1="1.5"
          x2="12"
          y2="22.5"
          stroke="currentColor"
          strokeWidth="4.2"
          strokeLinecap="round"
          transform={`rotate(${deg} 12 12)`}
        />
      ))}
    </svg>
  );
}
