"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { gsap, ScrollTrigger, registerGsap } from "@/lib/gsap";
import { lenisState } from "@/lib/lenisState";
import { useMediaQuery, useReducedMotion } from "@/lib/useMediaQuery";
import type { ServiceClusterData } from "../servicesData";
import ServiceCard from "./ServiceCard";
import GlassLensFilter, { useWebGLGlass } from "@/components/ui/GlassLensFilter";
import { SERVICE_DEMOS } from "./demos";
import "./stack.css";

// Matches the `@media (max-height: 540px)` block in stack.css, where cards
// stop stacking and steps are picked by tapping instead of scrolling.
const COMPACT_QUERY = "(max-height: 540px)";
// Phones, stacking: cards are only as tall as their content (see stack.css).
const PHONE_QUERY = "(max-width: 767px) and (min-height: 541px)";
const COVERED_SCALE = 0.92;
const COVERED_SHADE = 0.55;
// The covered card's content fades out as the next card slides over it:
// slowly while only the bottom of it is covered, gone by the time the new
// card docks.
const COVERED_FADE_EASE = "power1.in";

interface ServiceStackProps {
  clusters: ServiceClusterData[];
  onActive?: (index: number) => void;
}

export default function ServiceStack({ clusters, onActive }: ServiceStackProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sentinelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const spacerRefs = useRef<(HTMLDivElement | null)[]>([]);
  const stickyRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const shadeRefs = useRef<(HTMLDivElement | null)[]>([]);
  const stepTriggers = useRef<(ScrollTrigger | null)[]>([]);
  const onActiveRef = useRef(onActive);
  onActiveRef.current = onActive;

  const [steps, setSteps] = useState<number[]>(() => clusters.map(() => 0));
  const [activeCard, setActiveCard] = useState(0);
  const [inView, setInView] = useState(false);
  const reducedMotion = useReducedMotion();
  const compact = useMediaQuery(COMPACT_QUERY);
  const webglGlass = useWebGLGlass();

  const getFirstCard = useCallback(() => cardRefs.current[0] ?? null, []);
  const getRoot = useCallback(() => rootRef.current, []);

  const scenes = useMemo(() => clusters.map((c) => SERVICE_DEMOS[c.index]?.() ?? []), [clusters]);

  const setStepFor = useCallback((card: number, step: number) => {
    setSteps((prev) => (prev[card] === step ? prev : prev.map((v, i) => (i === card ? step : v))));
  }, []);

  useEffect(() => {
    registerGsap();
    const root = rootRef.current;
    if (!root) return;

    let cancelled = false;
    let ctx: gsap.Context | undefined;

    const setup = () => {
      if (cancelled) return;

      ctx = gsap.context(() => {
        ScrollTrigger.create({
          trigger: root,
          start: "top bottom",
          end: "bottom top",
          onToggle: (self) => setInView(self.isActive),
        });

        clusters.forEach((cluster, i) => {
          const sentinel = sentinelRefs.current[i];
          const spacer = spacerRefs.current[i];
          const sticky = stickyRefs.current[i];
          if (!sentinel || !spacer || !sticky) return;

          const count = cluster.items.length;
          // The progress value goes on the fill bars themselves: set on the
          // sticky wrapper, this inherited custom property restyled the whole
          // card (live demo included) on every scroll frame.
          const fills = Array.from(sticky.querySelectorAll<HTMLElement>(".svc-progress-fill"));
          const setItemProgress = (value: string) =>
            fills.forEach((el) => el.style.setProperty("--item-progress", value));
          // Resolved `top` of the sticky card in px — where it docks.
          const dockTop = () => parseFloat(getComputedStyle(sticky).top) || 0;

          ScrollTrigger.create({
            trigger: sentinel,
            start: "top 55%",
            onEnter: () => {
              setActiveCard(i);
              onActiveRef.current?.(i);
            },
            onLeaveBack: () => {
              const prev = Math.max(0, i - 1);
              setActiveCard(prev);
              onActiveRef.current?.(prev);
            },
          });

          if (compact) {
            stepTriggers.current[i] = null;
            setItemProgress("1");
            return;
          }

          // While the card is docked, scrolling through its spacer walks
          // the services one by one.
          const apply = (progress: number) => {
            const scaled = progress * count;
            const step = Math.min(count - 1, Math.floor(scaled));
            const local = progress >= 1 ? 1 : scaled - step;
            setItemProgress(local.toFixed(3));
            setStepFor(i, step);
          };

          stepTriggers.current[i] = ScrollTrigger.create({
            trigger: sentinel,
            start: () => `top ${dockTop()}px`,
            end: () => `+=${Math.max(1, spacer.offsetHeight)}`,
            invalidateOnRefresh: true,
            onUpdate: (self) => apply(self.progress),
            onRefresh: (self) => apply(self.progress),
          });

          // The card sliding in pushes the previous one back, and the
          // previous one's content fades out underneath it: the glass is
          // see-through, and that content showing through got in the way of
          // reading the new card. Its glass shell stays, so the stack's
          // edges still show above. The fade isn't motion, so it runs with
          // reduced motion too.
          const prevCard = cardRefs.current[i - 1];
          const prevShade = shadeRefs.current[i - 1];
          if (i > 0 && prevCard && prevShade) {
            // Its WebGL glass (ServiceGlass) is the shell: it stays.
            const prevContent = Array.from(prevCard.children).filter(
              (el) => el !== prevShade && el.tagName !== "CANVAS",
            );
            // Once the new card has docked, the previous one is covered but
            // for a shaded strip: its backdrop filter goes (stack.css), so
            // the cards docked underneath don't each keep recomputing one.
            const markCovered = (self: ScrollTrigger) =>
              prevCard.classList.toggle("svc-covered", self.progress >= 0.999);
            const cover = gsap.timeline({
              scrollTrigger: {
                trigger: sentinel,
                start: "top bottom",
                end: () => `top ${dockTop()}px`,
                scrub: true,
                invalidateOnRefresh: true,
                onUpdate: markCovered,
                onRefresh: markCovered,
                onLeave: markCovered,
                onEnterBack: markCovered,
              },
            });
            // autoAlpha, not opacity: once faded out the content also gets
            // `visibility: hidden`. At opacity 0 it was still painted, and
            // Chromium re-rasterising the glass (e.g. when the cursor left
            // the window) flashed the covered card's live preview through.
            cover.fromTo(prevContent, { autoAlpha: 1 }, { autoAlpha: 0, ease: COVERED_FADE_EASE }, 0);
            if (!reducedMotion) {
              cover
                .fromTo(prevCard, { scale: 1 }, { scale: COVERED_SCALE, ease: "none" }, 0)
                .fromTo(prevShade, { opacity: 0 }, { opacity: COVERED_SHADE, ease: "none" }, 0);
            }
          }
        });
      }, root);
    };

    if (document.fonts?.ready) {
      document.fonts.ready.then(setup);
    } else {
      setup();
    }

    return () => {
      cancelled = true;
      ctx?.revert();
      stepTriggers.current = [];
      cardRefs.current.forEach((card) => card?.classList.remove("svc-covered"));
    };
  }, [clusters, compact, reducedMotion, setStepFor]);

  // Phones: every card gets the tallest one's height, so a shorter card
  // sliding over a taller one covers it completely.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const query = window.matchMedia(PHONE_QUERY);
    let last = "";
    const equalize = () => {
      let value = "";
      if (query.matches) {
        root.style.removeProperty("--svc-card-min");
        const tallest = Math.max(0, ...cardRefs.current.map((card) => card?.offsetHeight ?? 0));
        value = `${Math.ceil(tallest)}px`;
        root.style.setProperty("--svc-card-min", value);
      } else {
        root.style.removeProperty("--svc-card-min");
      }
      if (value === last) return;
      last = value;
      // The cards' heights set the stack's, which every trigger from here
      // down depends on.
      ScrollTrigger.refresh();
    };

    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(equalize);
    };
    equalize();
    window.addEventListener("resize", schedule);
    query.addEventListener("change", schedule);
    document.fonts?.ready.then(schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      query.removeEventListener("change", schedule);
      root.style.removeProperty("--svc-card-min");
    };
  }, [clusters]);

  const selectStep = useCallback(
    (card: number, step: number) => {
      const st = stepTriggers.current[card];
      if (!st) {
        setStepFor(card, step);
        return;
      }
      const count = clusters[card].items.length;
      const target = st.start + ((step + 0.5) / count) * (st.end - st.start);
      const lenis = lenisState.instance;
      if (lenis) {
        lenis.scrollTo(target, { duration: reducedMotion ? 0 : 1.1, immediate: reducedMotion });
      } else {
        window.scrollTo({ top: target, behavior: reducedMotion ? "auto" : "smooth" });
      }
    },
    [clusters, reducedMotion, setStepFor],
  );

  return (
    <div
      ref={rootRef}
      className="svc-stack mx-auto max-w-[1320px] px-3 sm:px-6 lg:px-10"
      data-glass={webglGlass ? "webgl" : undefined}
      style={{ "--last": clusters.length - 1 } as CSSProperties}
    >
      <GlassLensFilter id="svc-glass-lens" getCard={getFirstCard} getRoot={getRoot} />
      {/* Cards must stay siblings in one container so earlier ones remain
          docked (sticky) underneath while later ones slide over them. */}
      {clusters.map((cluster, i) => (
        <Fragment key={cluster.index}>
          <div
            ref={(el) => {
              sentinelRefs.current[i] = el;
            }}
            aria-hidden="true"
          />
          <ServiceCard
            data={cluster}
            position={i}
            total={clusters.length}
            step={steps[i]}
            playing={inView && activeCard === i}
            scenes={scenes[i]}
            onSelect={(step) => selectStep(i, step)}
            stickyRef={(el) => {
              stickyRefs.current[i] = el;
            }}
            cardRef={(el) => {
              cardRefs.current[i] = el;
            }}
            shadeRef={(el) => {
              shadeRefs.current[i] = el;
            }}
            webglGlass={webglGlass}
          />
          <div
            ref={(el) => {
              spacerRefs.current[i] = el;
            }}
            className="svc-spacer"
            style={{ "--n": cluster.items.length } as CSSProperties}
            aria-hidden="true"
          />
        </Fragment>
      ))}
    </div>
  );
}
