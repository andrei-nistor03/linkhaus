"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { gsap, ScrollTrigger, registerGsap } from "@/lib/gsap";
import { useIsTouch, useReducedMotion } from "@/lib/useMediaQuery";
import { GRID_MAJOR_RATIO, hexToRgba } from "@/lib/gridTheme";

export const GRID_TILE = 64;
export const GRID_MAJOR_TILE = GRID_TILE * GRID_MAJOR_RATIO;
// The shared grid colours are too pale on paper, so these lines use ink.
const GRID_INK = "#0d0d0d";
// Line strengths, also drawn again behind the service cards' WebGL glass
// (ServiceGlass).
export const GRID_ALPHA = { minorDim: 0.28, majorDim: 0.48, minorLit: 0.64, majorLit: 0.96 };
const GRID_MINOR_DIM = hexToRgba(GRID_INK, GRID_ALPHA.minorDim);
const GRID_MAJOR_DIM = hexToRgba(GRID_INK, GRID_ALPHA.majorDim);
const GRID_MINOR_LIT = hexToRgba(GRID_INK, GRID_ALPHA.minorLit);
const GRID_MAJOR_LIT = hexToRgba(GRID_INK, GRID_ALPHA.majorLit);

// How fast the grid drifts relative to the page while the section is pinned
// under the viewport (1 = scrolls with the page, 0 = locked in place).
const PARALLAX_SPEED = 0.5;

// The handover from Work: its contours thin out to plain paper as it leaves
// (ContourField), the Services heading sits in that clean band, and the grid
// only fades in from just above the heading's end (--head-end, measured by
// Services.tsx) to a little below it.
const GRID_MASK = [
  "linear-gradient(to bottom, transparent 0, transparent calc(var(--head-end, var(--vh) * 40) - var(--vh) * 8), black calc(var(--head-end, var(--vh) * 40) + var(--vh) * 14), black calc(100% - var(--grid-fade) - var(--vh) * 12), transparent calc(100% - var(--grid-fade) * 0.4 - var(--vh) * 12))",
  "linear-gradient(to right, transparent, black 30%, black 70%, transparent)",
].join(", ");

// The grid's layers, for the service cards' WebGL glass (ServiceGlass),
// which draws the grid again behind each card.
export const servicesGrid: {
  mask: HTMLElement | null;
  grid: HTMLElement | null;
  light: HTMLElement | null;
} = { mask: null, grid: null, light: null };

export default function ServicesBackdrop() {
  const containerRef = useRef<HTMLDivElement>(null);
  const maskRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const parallaxRef = useRef<HTMLDivElement>(null);
  const gridLightRef = useRef<HTMLDivElement>(null);
  const isTouch = useIsTouch();
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    registerGsap();
    const container = containerRef.current;
    if (!container) return;

    // The grid spans the whole (very tall) section. Animating it turns it
    // into one giant GPU layer and the moving light mask repaints it every
    // frame, which phones can't afford (it's a likely cause of tab crashes).
    // Touch devices get the static grid only; desktop keeps the motion but
    // only while the section is on screen.
    if (isTouch) return;

    const ctx = gsap.context(() => {
      const loops: gsap.core.Tween[] = [];
      if (!reducedMotion && gridRef.current) {
        loops.push(
          gsap.to(gridRef.current, {
            x: -GRID_TILE,
            y: -GRID_TILE,
            duration: 40,
            ease: "none",
            repeat: -1,
          }),
        );
      }

      if (!reducedMotion && gridLightRef.current) {
        loops.push(
          gsap.fromTo(
            gridLightRef.current,
            { "--gx": "14%" },
            {
              "--gx": "86%",
              duration: 10,
              ease: "sine.inOut",
              yoyo: true,
              repeat: -1,
            },
          ),
          gsap.fromTo(
            gridLightRef.current,
            { "--gy": "18%" },
            {
              "--gy": "82%",
              duration: 7,
              ease: "sine.inOut",
              yoyo: true,
              repeat: -1,
            },
          ),
        );
      }

      if (loops.length) {
        loops.forEach((t) => t.pause());
        ScrollTrigger.create({
          trigger: container,
          start: "top bottom",
          end: "bottom top",
          onToggle: (self) =>
            loops.forEach((t) => (self.isActive ? t.play() : t.pause())),
        });
      }
    }, containerRef);

    return () => ctx.revert();
  }, [isTouch, reducedMotion]);

  useEffect(() => {
    servicesGrid.mask = maskRef.current;
    servicesGrid.grid = gridRef.current;
    servicesGrid.light = gridLightRef.current;
    return () => {
      servicesGrid.mask = servicesGrid.grid = servicesGrid.light = null;
    };
  }, [isTouch, reducedMotion]);

  // Parallax: the grid lives in a viewport-sized sticky layer, so it no longer
  // races past at page speed. On top of that it drifts slowly with scroll.
  // The pattern repeats every major tile, so the offset wraps at that size
  // and the layer only needs one extra tile of height. This layer is only a
  // viewport tall, so moving it is cheap on phones too.
  useEffect(() => {
    registerGsap();
    const container = containerRef.current;
    const layer = parallaxRef.current;
    if (!container || !layer || reducedMotion) return;

    const setY = gsap.quickSetter(layer, "y", "px");
    const st = ScrollTrigger.create({
      trigger: container,
      start: "top top",
      end: "bottom top",
      onUpdate: (self) => {
        const travelled =
          Math.max(0, self.scroll() - self.start) * PARALLAX_SPEED;
        setY(-(travelled % GRID_MAJOR_TILE));
      },
    });

    return () => st.kill();
  }, [reducedMotion]);

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 overflow-clip"
    >
      {/* Clear behind the heading, fades in just below it, stays at full
          strength all the way down the card stack and only fades out in the
          section's bottom padding, once the last card has scrolled away
          (--grid-fade matches Services.tsx's pb-*). The sides fade. */}
      <div
        ref={maskRef}
        className="absolute inset-0 [--grid-fade:calc(var(--vh)*7)] sm:[--grid-fade:calc(var(--vh)*8)]"
        style={{
          maskImage: GRID_MASK,
          WebkitMaskImage: GRID_MASK,
          maskComposite: "intersect",
          WebkitMaskComposite: "source-in",
        }}
      >
        {/* Sticky needs `overflow-clip` (not hidden) on the container above,
            or the container would become the sticky scroll box. */}
        <div className="sticky top-0 h-[calc(var(--lvh)*100)] overflow-hidden">
          <div
            ref={parallaxRef}
            className="absolute inset-x-0 top-0 will-change-transform"
            style={{ height: `calc(100% + ${GRID_MAJOR_TILE}px)` }}
          >
            <div
              ref={gridRef}
              className="absolute -inset-16"
              style={{
                backgroundImage: [
                  `linear-gradient(${GRID_MAJOR_DIM} 1px, transparent 1px)`,
                  `linear-gradient(90deg, ${GRID_MAJOR_DIM} 1px, transparent 1px)`,
                  `linear-gradient(${GRID_MINOR_DIM} 1px, transparent 1px)`,
                  `linear-gradient(90deg, ${GRID_MINOR_DIM} 1px, transparent 1px)`,
                ].join(", "),
                backgroundSize: `${GRID_MAJOR_TILE}px ${GRID_MAJOR_TILE}px, ${GRID_MAJOR_TILE}px ${GRID_MAJOR_TILE}px, ${GRID_TILE}px ${GRID_TILE}px, ${GRID_TILE}px ${GRID_TILE}px`,
              }}
            >
              {!reducedMotion && !isTouch && (
                <div
                  ref={gridLightRef}
                  className="absolute inset-0"
                  style={
                    {
                      "--gx": "50%",
                      "--gy": "50%",
                      backgroundImage: [
                        `linear-gradient(${GRID_MAJOR_LIT} 1px, transparent 1px)`,
                        `linear-gradient(90deg, ${GRID_MAJOR_LIT} 1px, transparent 1px)`,
                        `linear-gradient(${GRID_MINOR_LIT} 1px, transparent 1px)`,
                        `linear-gradient(90deg, ${GRID_MINOR_LIT} 1px, transparent 1px)`,
                      ].join(", "),
                      backgroundSize: `${GRID_MAJOR_TILE}px ${GRID_MAJOR_TILE}px, ${GRID_MAJOR_TILE}px ${GRID_MAJOR_TILE}px, ${GRID_TILE}px ${GRID_TILE}px, ${GRID_TILE}px ${GRID_TILE}px`,
                      maskImage:
                        "radial-gradient(ellipse 26% 22% at var(--gx) var(--gy), black, transparent 70%)",
                      WebkitMaskImage:
                        "radial-gradient(ellipse 26% 22% at var(--gx) var(--gy), black, transparent 70%)",
                    } as CSSProperties
                  }
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
