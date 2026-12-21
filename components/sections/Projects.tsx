"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { gsap, ScrollTrigger, registerGsap } from "@/lib/gsap";
import { galleryState } from "@/lib/galleryState";
import { lenisState } from "@/lib/lenisState";
import { useMediaQuery, useReducedMotion } from "@/lib/useMediaQuery";
import { usePauseOffscreen } from "@/lib/usePauseOffscreen";
import { useDeferredMount } from "@/lib/useDeferredMount";
import SceneErrorBoundary from "@/components/three/SceneErrorBoundary";
import type { ColumnRect } from "@/components/three/GalleryScene";
import WaveLabel from "@/components/ui/WaveLabel";
import { localizeProjects } from "@/components/projects/projectsData";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { toDisplayGlyphs } from "@/lib/i18n/displayGlyphs";
import {
  PROJECT_COUNT,
  SECTION_HEIGHT_DESKTOP,
  SECTION_HEIGHT_MOBILE,
  STACKED_COLUMN_HEIGHT,
  VERTICAL_QUERY,
  cardMetrics,
  scrollForCard,
  stripVisibleReach,
  WORK_TAIL_VH,
} from "@/lib/galleryLayout";

const loadGalleryScene = () => import("@/components/three/GalleryScene");
const GalleryScene = dynamic(loadGalleryScene, {
  ssr: false,
  loading: () => null,
});

const PAPER = "#f5f3ee";
const LABEL_COLOR = "rgba(13,13,13,0.8)";

const TITLE_SCALE_START = 3.2;
// Scroll over which the label shrinks from the middle of the screen into its
// corner, as a fraction of the viewport height.
const TITLE_SETTLE_VH = 0.42;
// How settled the label has to be before the project text shows up.
const TEXT_REVEAL_AT = 0.75;
// Stacked (phones, tablets): the text shows up this much scroll (fraction of
// the viewport height) before the first card starts coming into the column,
// so it has faded in by the time the card appears.
const STACKED_TEXT_LEAD_VH = 0.1;
// Minimum breathing room kept on each side of the viewport so the huge
// starting scale never crops the label off-screen on narrow devices.
const TITLE_VIEWPORT_MARGIN = 20;
// The label settles centered under the navbar; this is the gap kept between
// the two.
const LABEL_TOP_GAP = 18;
// On phones and short screens, scroll over which it then fades out, relative
// to the settle distance.
const MOBILE_LABEL_FADE = 0.2;
// While the stage rises in from the hero, the label fades in between these
// two points: how far the stage's top still is from the top of the screen,
// as a fraction of the viewport height.
const LABEL_ARRIVE_FROM = 0.5;
const LABEL_ARRIVE_TO = 0.1;
// Elsewhere it stays until the first card scrolls up into it (the label sits
// over the cards' column), fading between these points past the first card's
// centered position, in card spacings.
const LABEL_YIELD_FROM = 0.1;
const LABEL_YIELD_TO = 0.4;
const LABEL_LEAVES_QUERY = `${VERTICAL_QUERY}, (max-width: 1279px) and (max-height: 599px)`;
// How far past the halfway point between two cards the scroll has to travel
// before the text switches, so it doesn't flicker back and forth.
const ACTIVE_HYSTERESIS = 0.08;
// Room between the project text and the edge of the panel behind it.
const panelPadding = () => Math.min(36, Math.max(14, window.innerWidth * 0.02));
// Stacked (phones, tablets): the panel reaches this far past the text area,
// close to the screen's edges on phones.
const stackedPadding = () => Math.min(40, Math.max(16, window.innerWidth * 0.05));
// Stacked: room kept between the glass panel and the bottom of the screen,
// and the least the cards' column shrinks to (fraction of the stage height)
// to make room for the text, however long it is.
const STACKED_BOTTOM_GAP = 12;
const STACKED_COLUMN_MIN = 0.3;
// Matches the glass's corner radius (ContourField).
const PANEL_RADIUS = 22;
// Space kept between the glass panel and the cards, side by side.
const cardGap = () => Math.min(48, Math.max(20, window.innerWidth * 0.022));

export default function Projects() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const tailRef = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLHeadingElement>(null);
  const reducedMotion = useReducedMotion();
  const isMobile = useMediaQuery(VERTICAL_QUERY);
  const labelLeaves = useMediaQuery(LABEL_LEAVES_QUERY);
  const { dict } = useI18n();
  const projects = useMemo(() => localizeProjects(dict.projects.items), [dict]);
  usePauseOffscreen(wrapperRef);
  const sceneMounted = useDeferredMount(pinRef, { preload: loadGalleryScene });

  const [activeIndex, setActiveIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const pitchRef = useRef(0);
  const [column, setColumn] = useState<ColumnRect | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const textClipRef = useRef<HTMLDivElement>(null);
  const articleRefs = useRef<(HTMLElement | null)[]>([]);
  const activeRef = useRef(0);
  activeRef.current = activeIndex;
  const placePanelRef = useRef<(animate: boolean) => void>(() => {});

  useEffect(() => {
    registerGsap();
    const nav = document.querySelector("nav");

    const centerOffset = { x: 0, y: 0 };
    const settleOffset = { x: 0, y: 0 };
    let scaleStart = TITLE_SCALE_START;
    let labelHeight = 0;
    let labelCenterY = 0;
    let settleDistance = 1;
    // Stacked: how far before card 0's center scroll position its top edge
    // first shows at the bottom of the column.
    let cardEnterLead = 0;
    // Where a centered card's bottom edge sits in the stage (px from its top).
    let cardBottom = 0;

    function measure() {
      const label = labelRef.current;
      const pin = pinRef.current;
      const column = columnRef.current;
      if (!label || !pin || !column) return;

      const metrics = cardMetrics(column.clientWidth, column.clientHeight);
      pitchRef.current = metrics.pitch;
      cardEnterLead = metrics.height / 2 + stripVisibleReach(column.clientHeight);
      cardBottom = column.offsetTop + column.clientHeight / 2 + metrics.height / 2;
      const rect = {
        left: column.offsetLeft,
        top: column.offsetTop,
        width: column.clientWidth,
        height: column.clientHeight,
      };
      setColumn((prev) =>
        prev &&
        prev.left === rect.left &&
        prev.top === rect.top &&
        prev.width === rect.width &&
        prev.height === rect.height
          ? prev
          : rect,
      );
      settleDistance = window.innerHeight * TITLE_SETTLE_VH;

      const prevTransform = label.style.transform;
      label.style.transform = "none";
      const labelRect = label.getBoundingClientRect();
      const pinRect = pin.getBoundingClientRect();
      label.style.transform = prevTransform;
      const labelCenterX = labelRect.left - pinRect.left + labelRect.width / 2;
      labelCenterY = labelRect.top - pinRect.top + labelRect.height / 2;
      labelHeight = labelRect.height;
      centerOffset.x = window.innerWidth / 2 - labelCenterX;
      centerOffset.y = window.innerHeight / 2 - labelCenterY;

      // Cap the zoomed-in start scale so the label always fits inside the
      // viewport width on narrow screens instead of cropping off-screen.
      const safeWidth = window.innerWidth - TITLE_VIEWPORT_MARGIN * 2;
      const maxScale = labelRect.width > 0 ? safeWidth / labelRect.width : TITLE_SCALE_START;
      scaleStart = Math.max(1, Math.min(TITLE_SCALE_START, maxScale));

      // Settles centered under the navbar, straight up from the middle of the
      // screen. The navbar moves, so its y is recomputed every frame in onTick.
      settleOffset.x = centerOffset.x;
      settleOffset.y = 0;
    }
    measure();
    window.addEventListener("resize", measure);
    // Stacked, the column also changes height with the text below it (see
    // the fitting effect), without the window resizing.
    let measureFrame = 0;
    const columnObserver = new ResizeObserver(() => {
      cancelAnimationFrame(measureFrame);
      measureFrame = requestAnimationFrame(measure);
    });
    if (columnRef.current) columnObserver.observe(columnRef.current);
    // The label's size changes once the display font swaps in.
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) measure();
    });

    // onTick below only needs to run while the section is on screen.
    let inView = false;

    const ctx = gsap.context(() => {
      const stuck = ScrollTrigger.create({
        trigger: wrapperRef.current,
        start: "top top",
        // CSS sticky does the pinning (see Hero.tsx); the range is exactly
        // how long the stage stays stuck.
        end: () =>
          `+=${Math.max(1, wrapperRef.current!.offsetHeight - pinRef.current!.offsetHeight)}`,
        invalidateOnRefresh: true,
      });

      // No scrub: the cards have to move exactly with the page, like any other
      // content. Lenis already smooths the wheel.
      let tail = 0;
      const sync = () => {
        galleryState.stuckRange = stuck.end - stuck.start;
        galleryState.scrollRange = Math.max(0, galleryState.stuckRange - tail);
        galleryState.scroll = stuck.scroll() - stuck.start;
      };
      const measureTail = () => {
        tail = tailRef.current?.offsetHeight ?? 0;
        sync();
      };
      ScrollTrigger.create({
        trigger: wrapperRef.current,
        start: "top bottom",
        end: "bottom top",
        onToggle: (self) => {
          inView = self.isActive;
        },
        onUpdate: sync,
        onRefresh: measureTail,
      });
    }, wrapperRef);
    // Every trigger further down the page (Services, the Contact veil, ...)
    // depends on this section's height, so re-measure them all whenever the
    // layout mode flips.
    ScrollTrigger.refresh();

    const onTick = () => {
      if (!inView) return;
      const { scroll, scrollRange } = galleryState;

      // Read the nav's position before any of the style writes below, so it
      // doesn't force a fresh layout every frame.
      if (nav) {
        const navBottom = nav.getBoundingClientRect().bottom;
        settleOffset.y = navBottom + LABEL_TOP_GAP + labelHeight / 2 - labelCenterY;
      }

      // Solid once stuck: hides whatever is left of the hero's fade after a fast
      // scroll or a nav jump.
      if (pinRef.current) pinRef.current.style.backgroundColor = scroll < 0 ? "" : PAPER;

      // After the last card lands it carries on up. Its text and panel stay
      // put until the card's bottom edge comes level with the panel's, then
      // rise with it (while the stage is stuck; after that the page carries
      // everything). Stacked, the text sits below the cards, so it goes
      // along straight away.
      const tail = Math.max(0, galleryState.stuckRange - scrollRange);
      const past = Math.max(0, scroll - scrollRange);
      const panel = galleryState.panel;
      const holdFor = Math.max(0, cardBottom - (panel.y + panel.height));
      const leaveY = Math.max(0, Math.min(past, tail) - holdFor);
      if (leaveY !== galleryState.leave.y) {
        galleryState.leave.y = leaveY;
        galleryState.leave.alpha = 1;
        if (textClipRef.current) {
          textClipRef.current.style.transform = leaveY ? `translateY(${-leaveY}px)` : "";
        }
      }

      const pitch = pitchRef.current;
      if (pitch > 0) {
        const along = (scroll - scrollForCard(0, scrollRange, pitch)) / pitch;
        if (Math.abs(along - galleryState.activeIndex) > 0.5 + ACTIVE_HYSTERESIS) {
          const next = gsap.utils.clamp(0, PROJECT_COUNT - 1, Math.round(along));
          galleryState.activeIndex = next;
          setActiveIndex(next);
        }
      }

      const settleRaw = gsap.utils.clamp(0, 1, scroll / settleDistance);
      // Stacked, the text is tied to the first card instead: it's showing
      // before the card comes in.
      const textIn =
        isMobile && pitch > 0
          ? scroll >=
            scrollForCard(0, scrollRange, pitch) - cardEnterLead - window.innerHeight * STACKED_TEXT_LEAD_VH
          : settleRaw > TEXT_REVEAL_AT;
      setRevealed(reducedMotion || textIn);

      if (labelRef.current) {
        const settle = reducedMotion ? 1 : settleRaw * settleRaw * (3 - 2 * settleRaw);
        const scale = gsap.utils.interpolate(scaleStart, 1, settle);
        const tx = gsap.utils.interpolate(centerOffset.x, settleOffset.x, settle);
        const ty = gsap.utils.interpolate(centerOffset.y, settleOffset.y, settle);
        labelRef.current.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
        // Fades in as it rises with the stage, instead of sliding in cut off
        // by the bottom of the screen.
        const vh = window.innerHeight;
        const arrive = reducedMotion
          ? 1
          : gsap.utils.clamp(0, 1, (scroll / vh + LABEL_ARRIVE_FROM) / (LABEL_ARRIVE_FROM - LABEL_ARRIVE_TO));
        // On phones the label's spot is needed by the cards (upright) or the
        // nav pill (sideways), so it bows out right after landing.
        const leave = labelLeaves
          ? gsap.utils.clamp(0, 1, (scroll / settleDistance - 1) / MOBILE_LABEL_FADE)
          : pitch > 0
            ? gsap.utils.clamp(
                0,
                1,
                ((scroll - scrollForCard(0, scrollRange, pitch)) / pitch - LABEL_YIELD_FROM) /
                  (LABEL_YIELD_TO - LABEL_YIELD_FROM),
              )
            : 0;
        labelRef.current.style.opacity = String(arrive * arrive * (1 - leave));
      }
    };
    gsap.ticker.add(onTick);

    return () => {
      cancelled = true;
      gsap.ticker.remove(onTick);
      window.removeEventListener("resize", measure);
      columnObserver.disconnect();
      cancelAnimationFrame(measureFrame);
      ctx.revert();
      galleryState.scroll = 0;
      galleryState.leave = { y: 0, alpha: 1 };
    };
  }, [reducedMotion, isMobile, labelLeaves]);

  // Stacked: the tallest project's text, and the glass around it, has to fit
  // between the cards' column and the bottom of the screen. When it doesn't
  // (short phones, long descriptions), the column gives up the difference,
  // which makes the cards smaller (see STACKED_COLUMN_HEIGHT).
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const pin = pinRef.current;
    const column = columnRef.current;
    const grid = gridRef.current;
    if (!wrapper || !pin || !column || !grid) return;
    if (!isMobile) {
      wrapper.style.removeProperty("--stack-fit");
      return;
    }

    let last = "";
    const fit = () => {
      const tallest = Math.max(0, ...articleRefs.current.map((article) => article?.offsetHeight ?? 0));
      const gridPadding = parseFloat(getComputedStyle(grid).paddingTop) || 0;
      const room =
        pin.clientHeight - column.offsetTop - gridPadding - tallest - stackedPadding() - STACKED_BOTTOM_GAP;
      const value = `${Math.floor(Math.max(pin.clientHeight * STACKED_COLUMN_MIN, room))}px`;
      if (value === last) return;
      last = value;
      wrapper.style.setProperty("--stack-fit", value);
      // The text moved with the column, and the section's height changed
      // with it, which every trigger further down depends on.
      placePanelRef.current(false);
      ScrollTrigger.refresh();
    };

    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(pin);
    articleRefs.current.forEach((article) => article && observer.observe(article));
    fit();

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      wrapper.style.removeProperty("--stack-fit");
    };
  }, [isMobile]);

  // The glass panel wraps whichever project's text is showing, resizing as
  // the projects change. The scene draws it from galleryState.panel.
  useEffect(() => {
    const grid = gridRef.current;
    const textClip = textClipRef.current;
    if (!grid || !textClip) return;
    const state = galleryState.panel;

    // The text layer is cut to the panel, rounded like the glass.
    const clipText = () => {
      const right = textClip.clientWidth - state.x - state.width;
      const bottom = textClip.clientHeight - state.y - state.height;
      textClip.style.clipPath = `inset(${state.y}px ${right}px ${bottom}px ${state.x}px round ${PANEL_RADIUS}px)`;
    };

    const range = document.createRange();
    // Right edge of what's actually drawn in an element: its longest line,
    // not its box, which spans the whole column.
    const inkRight = (el: Element) => {
      range.selectNodeContents(el);
      let right = 0;
      for (const rect of range.getClientRects()) right = Math.max(right, rect.right);
      return right;
    };
    // Width of what an article draws, up to the end of its longest line.
    const inkWidth = (article: HTMLElement) => {
      const start = article.getBoundingClientRect().left;
      let width = 0;
      for (const el of article.querySelectorAll<HTMLElement>("h3, p, a")) {
        if (!el.offsetParent) continue; // the link variant hidden on this layout
        const right = el.tagName === "A" ? el.getBoundingClientRect().right : inkRight(el);
        width = Math.max(width, right - start);
      }
      return width;
    };

    // Offsets ignore the articles' slide transforms, so this is where the
    // active one comes to rest.
    const place = (animate: boolean) => {
      const column = columnRef.current;
      if (!column) return;
      const sideBySide = grid.offsetLeft < column.offsetLeft;
      const padding = sideBySide ? panelPadding() : stackedPadding();
      const cardWidth = cardMetrics(column.clientWidth, column.clientHeight).width;
      const cardLeft = column.offsetLeft + (column.clientWidth - cardWidth) / 2;
      // Where the panel's right edge goes when side by side: just short of
      // the cards, so the text and the card can be taken in at a glance.
      const panelRight = cardLeft - cardGap();

      let target = { x: 0, y: 0, width: 0, height: 0 };
      articleRefs.current.forEach((article, i) => {
        if (!article) return;
        // Side by side, each project's text is as wide as its title (see the
        // description's max-width)...
        const title = article.querySelector("h3");
        if (title) {
          const width = `${Math.ceil(inkRight(title) - article.getBoundingClientRect().left)}px`;
          if (article.style.getPropertyValue("--title-w") !== width) article.style.setProperty("--title-w", width);
        }
        // ...and pushed right, against the cards.
        const width = inkWidth(article);
        const left = grid.offsetLeft + article.offsetLeft;
        const shift = sideBySide ? Math.max(0, panelRight - padding - (left + width)) : 0;
        const value = `${Math.round(shift)}px`;
        if (article.style.getPropertyValue("--tw-translate-x") !== value) {
          article.style.setProperty("--tw-translate-x", value);
        }
        if (i !== activeRef.current) return;
        // Stacked, it's the full width of the (centered) text area, whatever
        // the text: edge to edge on phones, narrower on tablets.
        const x = sideBySide ? left + Math.round(shift) - padding : grid.offsetLeft - padding;
        let right = sideBySide ? x + width + padding * 2 : grid.offsetLeft + grid.offsetWidth + padding;
        if (sideBySide) right = Math.min(right, cardLeft - 12);
        target = {
          x,
          y: grid.offsetTop + article.offsetTop - padding,
          width: right - x,
          height: article.offsetHeight + padding * 2,
        };
      });
      gsap.to(state, {
        ...target,
        duration: animate && !reducedMotion ? 0.8 : 0,
        ease: "expo.out",
        overwrite: "auto",
        onUpdate: clipText,
        onComplete: clipText,
      });
    };
    placePanelRef.current = place;

    // Text reflows on resize, language switch and font swap. Placing on the
    // next frame keeps the widths it sets from re-triggering the observer
    // inside its own callback.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => place(false));
    });
    observer.observe(grid);
    articleRefs.current.forEach((article) => article && observer.observe(article));

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      placePanelRef.current = () => {};
      gsap.killTweensOf(state);
      Object.assign(state, { width: 0, height: 0, alpha: 0 });
    };
  }, [reducedMotion]);

  useEffect(() => {
    placePanelRef.current(true);
  }, [activeIndex]);

  useEffect(() => {
    gsap.to(galleryState.panel, {
      alpha: revealed ? 1 : 0,
      duration: reducedMotion ? 0 : 0.6,
      ease: "power2.out",
      overwrite: "auto",
    });
  }, [revealed, reducedMotion]);

  // Every project's link stays in the tab order; focusing one that isn't
  // showing scrolls its card to the center.
  const scrollToProject = (i: number) => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const top =
      wrapper.getBoundingClientRect().top +
      window.scrollY +
      scrollForCard(i, galleryState.scrollRange, pitchRef.current);
    if (lenisState.instance) lenisState.instance.scrollTo(top);
    else window.scrollTo(0, top);
  };

  const renderLink = (url: string, i: number, active: boolean, layout: string) => (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      data-cursor="link"
      onFocus={(e) => {
        if (!active && e.currentTarget.matches(":focus-visible")) scrollToProject(i);
      }}
      className={`rounded-full border border-ink px-3.5 py-2 font-mono text-[11px] text-ink transition-colors duration-300 ease-art hover:bg-ink hover:text-paper md:px-5 md:py-2.5 md:text-xs split:px-5 split:py-2.5 split:text-xs short:px-3 short:py-1.5 short:text-[11px] ${layout} ${
        active ? "pointer-events-auto" : ""
      }`}
    >
      {new URL(url).host}
    </a>
  );

  return (
    <section
      id="work"
      ref={wrapperRef}
      // Height comes from CSS (the split breakpoint is the complement of VERTICAL_QUERY), so
      // it's right from the first paint. Set from JS it rendered at the
      // desktop height on phones until hydration finished, which pushed
      // every ScrollTrigger below it (e.g. the Contact veil) out of place.
      //
      // The negative margin overlaps the end of the hero, so the title rises in
      // while the hero fades to paper instead of after a blank screen.
      className="relative mt-[calc(var(--vh)*-55)] h-[var(--h-mobile)] split:h-[var(--h-desktop)]"
      style={
        {
          "--stack-col": STACKED_COLUMN_HEIGHT,
          "--h-mobile": SECTION_HEIGHT_MOBILE,
          "--h-desktop": SECTION_HEIGHT_DESKTOP,
        } as React.CSSProperties
      }
    >
      {/* Only measured: the stuck scroll after the last card lands. */}
      <div
        ref={tailRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute left-0 top-0 w-px"
        style={{ height: `calc(var(--vh) * ${WORK_TAIL_VH})` }}
      />
      {/* See-through until it sticks (onTick), so it doesn't cover the hero. */}
      <div ref={pinRef} className="sticky top-0 h-[calc(var(--vh)*100)] w-full overflow-hidden">
        {sceneMounted && column && (
          <SceneErrorBoundary
            fallback={
              <div className="absolute flex items-center justify-center px-[6%]" style={column}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={projects[activeIndex].thumbnail} alt="" className="w-full rounded-xl" />
              </div>
            }
          >
            <GalleryScene column={column} />
          </SceneErrorBoundary>
        )}

        {/* The cards' column: only measured, the scene draws into the whole
            stage. Its size is mirrored in lib/galleryLayout.ts. */}
        <div
          ref={columnRef}
          aria-hidden="true"
          className="pointer-events-none invisible absolute right-0 top-[calc(var(--svh)*5)] h-[var(--stack-col)] w-full split:right-[6vw] split:top-[calc(var(--vh)*5)] split:h-full split:w-[50vw]"
        />

        {/* Lines up with the project text, underneath the nav pill wherever
            there's the height for that. */}
        <h2
          ref={labelRef}
          className="pointer-events-none absolute left-5 top-5 z-10 whitespace-nowrap font-display font-black uppercase leading-[0.85] tracking-wide [font-variation-settings:'wght'_900,'CNTR'_0] text-[clamp(1.9rem,4.4vw,3.75rem)] split:left-[9vw] split:top-24 short:top-8"
          style={{ color: LABEL_COLOR, willChange: "transform" }}
        >
          <WaveLabel text={toDisplayGlyphs(dict.projects.label)} reducedMotion={reducedMotion} />
        </h2>

        {/* All projects share one grid cell and crossfade; the previous one
            leaves upwards and the next arrives from below, with the scroll. */}
        {/* Clipped to the glass panel's current shape (see the panel effect),
            so the text only ever moves within the card. */}
        <div ref={textClipRef} className="pointer-events-none absolute inset-0 z-10">
          <div
            ref={gridRef}
            className="pointer-events-none absolute inset-x-[8vw] top-[calc(var(--svh)*5_+_var(--stack-col))] grid pt-5 sm:inset-x-[14vw] split:inset-x-auto split:inset-y-0 split:top-[calc(var(--vh)*5)] split:bottom-[calc(var(--vh)*-5)] split:left-[9vw] split:w-[34vw] split:content-center split:pt-20 short:left-[4vw] short:w-[37vw] short:pt-16"
          >
            {projects.map((project, i) => {
              const active = revealed && i === activeIndex;
              return (
                <article
                  key={project.index}
                  ref={(el) => {
                    articleRefs.current[i] = el;
                  }}
                  className={`relative col-start-1 row-start-1 flex transform flex-col self-start transition-[opacity,transform] ease-art ${
                    active
                      ? "opacity-100 delay-100 duration-700 motion-reduce:delay-0"
                      : `opacity-0 duration-200 ${i < activeIndex ? "-translate-y-6" : "translate-y-6"} motion-reduce:translate-y-0`
                  }`}
                >
                  {/* Phones and short screens: the link sits beside the title,
                      which wraps if it needs the room. */}
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 font-display font-black uppercase leading-[0.85] text-ink [font-variation-settings:'wght'_800,'CNTR'_0] text-[length:max(1.75rem,min(clamp(2.75rem,7.5vw,8rem),calc(var(--svh)*6.5)))] split:text-[clamp(2.75rem,7.5vw,8rem)] short:text-[2.5rem]">
                      {toDisplayGlyphs(project.title)}
                    </h3>
                    {project.url && renderLink(project.url, i, active, "shrink-0 split:hidden short:block")}
                  </div>
                  <p className="font-mono-label mt-2 text-[11px] text-ink md:mt-3 md:text-xs split:mt-4 split:text-xs short:mt-1">
                    {project.type} — {project.year}
                  </p>
                  <p className="mt-2 max-w-[52ch] text-justify hyphens-auto split:max-w-[max(var(--title-w,52ch),22rem)] short:max-w-[52ch] text-[0.8125rem] leading-snug text-ink [@media(max-width:639px)_and_(max-height:600px)]:text-[0.71875rem] md:mt-3 md:text-base md:leading-normal split:mt-5 split:text-[clamp(0.9rem,1.15vw,1.125rem)] split:leading-relaxed short:mt-2 short:text-[0.75rem] short:leading-snug">
                    {project.description}
                  </p>
                  <p className="mt-2 max-w-[52ch] font-mono split:max-w-[max(var(--title-w,52ch),22rem)] short:max-w-[52ch] text-[11px] leading-relaxed text-ink md:mt-3 md:text-xs split:mt-5 split:text-xs split:leading-relaxed short:mt-1.5 short:text-[10px]">
                    {project.tags.join(" / ")}
                  </p>
                  {project.url && renderLink(project.url, i, active, "hidden split:block split:mt-7 split:self-start short:hidden")}
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
