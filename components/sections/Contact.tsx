"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent } from "react";
import { gsap, registerGsap } from "@/lib/gsap";
import { isTouchDevice, useIsTouch, useReducedMotion } from "@/lib/useMediaQuery";
import { usePauseOffscreen } from "@/lib/usePauseOffscreen";
import TypeRows, { type RowsGlassState } from "@/components/contact/TypeRows";
import ContactGlass from "@/components/contact/ContactGlass";
import ContactForm from "@/components/contact/ContactForm";
import GlassLensFilter, { useWebGLGlass } from "@/components/ui/GlassLensFilter";
import WaveLabel from "@/components/ui/WaveLabel";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { toDisplayGlyphs } from "@/lib/i18n/displayGlyphs";

// Studio status: shown in the studio's own time zone, "in the studio" during
// these hours (Mon–Fri).
const TIME_ZONE = "Europe/Bucharest";
const STUDIO_OPEN_HOUR = 9;
const STUDIO_CLOSE_HOUR = 19;

// Height of one headline row: the same wall of tightly stacked rows on every
// screen, width-led on phones and tablets, height-led on desktop.
const ROW_SIZE = "[--row:clamp(4.5rem,min(calc(var(--vh)*22),32vw),17rem)]";
// Below desktop: the three rows together are this much taller than the form
// column, so they reach past its top and bottom.
const SMALL_ROW_SCALE = 1.3;

// Throw per keystroke, relative to focusing a field.
const KEY_IMPULSE = 0.22;
// Throw when a message goes through.
const SENT_IMPULSE = 3;

const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export default function Contact() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const taglineRef = useRef<HTMLDivElement>(null);
  // Read every frame by the rows, so refs rather than state.
  const hoverRef = useRef(false);
  const focusRef = useRef(false);
  const impulseRef = useRef(0);
  const rowsGlassRef = useRef<RowsGlassState | null>(null);
  const webglGlass = useWebGLGlass();
  const reducedMotion = useReducedMotion();
  const isTouch = useIsTouch();
  const { dict } = useI18n();
  usePauseOffscreen(sectionRef);

  const c = dict.contact;
  const rowLines = useMemo(() => c.titleLines.map((l) => toDisplayGlyphs(l)), [c.titleLines]);

  const getWindow = useCallback(() => windowRef.current, []);
  const getSection = useCallback(() => sectionRef.current, []);

  // Three rows on every screen, as on desktop. There the rows are sized
  // from the viewport and show beside the form; below desktop the form spans
  // the width, so the rows are sized from the form column instead, a little
  // taller than a third of it, so the top and bottom rows reach past the
  // form as they do on desktop.
  useEffect(() => {
    const stage = stageRef.current;
    const column = columnRef.current;
    if (!stage || !column) return;
    const desktop = window.matchMedia("(min-width: 1024px)");

    const fit = () => {
      if (desktop.matches) {
        stage.style.removeProperty("--row");
        stage.style.height = "";
        return;
      }
      const row = (column.offsetHeight * SMALL_ROW_SCALE) / 3;
      if (!row) return;
      stage.style.setProperty("--row", `${row.toFixed(2)}px`);
      stage.style.height = `${(row * 3).toFixed(2)}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(column);
    desktop.addEventListener("change", fit);
    return () => {
      observer.disconnect();
      desktop.removeEventListener("change", fit);
      stage.style.removeProperty("--row");
      stage.style.height = "";
    };
  }, []);

  // Intro: the headline rows rise out of their masks one after another, then
  // the eyebrow, the status line, the glass form and its tiles, and the
  // availability line under it.
  useEffect(() => {
    registerGsap();
    const section = sectionRef.current;
    const stage = stageRef.current;
    const win = windowRef.current;
    const top = topRef.current;
    const status = statusRef.current;
    const tagline = taglineRef.current;
    if (!section || !stage || !win || !top || !status || !tagline) return;
    const risers = Array.from(stage.querySelectorAll<HTMLElement>("[data-row-riser]"));
    const tiles = Array.from(win.querySelectorAll<HTMLElement>("[data-tile]"));

    let cancelled = false;
    let ctx: gsap.Context | undefined;
    const blur = (px: number) => (isTouchDevice() ? {} : { filter: `blur(${px}px)` });

    const setup = () => {
      if (cancelled) return;
      ctx = gsap.context(() => {
        if (reducedMotion) {
          gsap.set([top, status, ...risers, win, ...tiles, tagline], {
            opacity: 1,
            y: 0,
            yPercent: 0,
            scale: 1,
            filter: "blur(0px)",
          });
          return;
        }

        gsap.set(risers, { yPercent: 110 });
        gsap.set([top, status, tagline], { opacity: 0, y: 12 });
        gsap.set(win, { opacity: 0, y: 60, scale: 0.97, ...blur(10) });
        gsap.set(tiles, { opacity: 0, y: 18 });

        gsap
          .timeline({ scrollTrigger: { trigger: section, start: "top 60%", once: true } })
          .to(risers, { yPercent: 0, duration: 1.4, ease: "expo.out", stagger: { each: 0.12, from: "center" } })
          .to(top, { opacity: 1, y: 0, duration: 0.8, ease: "power2.out" }, 0.2)
          .to(status, { opacity: 1, y: 0, duration: 0.8, ease: "power2.out" }, 0.3)
          .to(win, { opacity: 1, y: 0, scale: 1, ...blur(0), duration: 1.2, ease: "expo.out" }, 0.35)
          .to(tiles, { opacity: 1, y: 0, duration: 0.8, ease: "expo.out", stagger: 0.07 }, 0.6)
          .to(tagline, { opacity: 1, y: 0, duration: 0.8, ease: "power2.out" }, 0.95)
          .set([...risers, win], { clearProps: "willChange,filter" });
      }, sectionRef);
    };

    if (document.fonts?.ready) {
      document.fonts.ready.then(setup);
    } else {
      setup();
    }

    return () => {
      cancelled = true;
      ctx?.revert();
    };
  }, [reducedMotion]);

  // Focusing a field (or moving to the next one) throws the rows; typing
  // keeps feeding them small throws.
  const onFormFocus = (e: FocusEvent<HTMLDivElement>) => {
    focusRef.current = true;
    const t = e.target as HTMLElement;
    if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") impulseRef.current += 1;
  };
  const onFormBlur = (e: FocusEvent<HTMLDivElement>) => {
    focusRef.current = e.currentTarget.contains(e.relatedTarget as Node | null);
  };
  const onFormInput = () => {
    impulseRef.current += KEY_IMPULSE;
  };

  const windowLabel = dict.nav.links.find((l) => l.href === "#contact")?.label ?? "Contact";

  return (
    <section
      id="contact"
      ref={sectionRef}
      className="relative isolate overflow-hidden bg-paper"
      data-glass={webglGlass ? "webgl" : undefined}
    >
      <GlassLensFilter id="contact-glass-lens" getCard={getWindow} getRoot={getSection} />

      {/* The rows are decorative; this is the headline for screen readers. */}
      <h2 className="sr-only">{c.titleLines.join(" ")}</h2>

      <div className="relative mx-auto flex w-full flex-col pb-40 pt-[11rem] sm:pb-48 sm:pt-[13rem] lg:pb-56 lg:pt-[15rem]">
        {/* Top: what this is. */}
        <div ref={topRef} className="flex justify-center px-5">
          <p className="inline-flex items-center gap-2.5 rounded-full bg-surface/85 px-5 py-2.5 font-mono-label text-[0.74rem] text-ink shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_6px_20px_-10px_rgba(60,35,130,0.25)] sm:px-6 sm:py-3 sm:text-[0.86rem]">
            <span className="h-2 w-2 rounded-full bg-accent-violet" aria-hidden="true" />
            <WaveLabel text={c.eyebrow} reducedMotion={reducedMotion} />
          </p>
        </div>

        {/* Stage: the headline rows full-bleed, the glass form over them. */}
        <div
          ref={stageRef}
          className={`relative mt-4 flex items-center justify-center sm:mt-3 lg:min-h-[calc(var(--row)*3)] ${ROW_SIZE}`}
        >
          <TypeRows
            lines={rowLines}
            hoverRef={hoverRef}
            focusRef={focusRef}
            impulseRef={impulseRef}
            reducedMotion={reducedMotion}
            isTouch={isTouch}
            glassRef={rowsGlassRef}
          />
          {/* Film grain over the type, under the glass, for print-like depth.
              Touch devices skip the multiply: blending over rows that move
              every frame redoes the blend every frame, and at 7% the plain
              grain looks much the same. */}
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.07] [@media(pointer:fine)]:mix-blend-multiply"
            aria-hidden="true"
            style={{ backgroundImage: GRAIN }}
          />

          <div
            onFocus={onFormFocus}
            onBlur={onFormBlur}
            onInput={onFormInput}
            ref={columnRef}
            onPointerLeave={() => {
              hoverRef.current = false;
            }}
            className="relative z-10 flex w-full max-w-[40rem] flex-col items-center gap-3 px-5 py-4 sm:gap-4 sm:px-0"
          >
            <div ref={statusRef} className="glass-pill px-4 py-2">
              <StudioStatus
                location={c.card.location}
                openLabel={c.card.open}
                closedLabel={c.card.closed}
                weekendLabel={c.card.weekend}
              />
            </div>
            <ContactForm
              ref={windowRef}
              copy={c}
              windowLabel={windowLabel}
              glass={webglGlass ? <ContactGlass rowsRef={rowsGlassRef} /> : null}
              onSubmitEnter={() => {
                hoverRef.current = true;
              }}
              onSubmitLeave={() => {
                hoverRef.current = false;
              }}
              onSent={() => {
                // A big throw and a full contrast flash across the rows.
                impulseRef.current += SENT_IMPULSE;
                hoverRef.current = false;
              }}
            />
            <div ref={taglineRef} className="flex items-center gap-2.5 glass-pill px-4 py-2">
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent-violet" />
              <span className="font-mono-label text-[0.62rem] text-ink sm:text-[0.72rem]">{c.availability}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Whether the studio is in right now, with its local time: clearly the
 *  studio's time, not the visitor's. */
function StudioStatus({
  location,
  openLabel,
  closedLabel,
  weekendLabel,
}: {
  location: string;
  openLabel: string;
  closedLabel: string;
  weekendLabel: string;
}) {
  const clock = useStudioClock();
  return (
    <p className="flex min-h-4 items-center gap-2 font-mono-label text-[0.62rem] text-ink sm:text-[0.72rem]">
      {clock && (
        <>
          <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
            {clock.open && (
              <span className="absolute inset-0 animate-ping rounded-full bg-accent-violet/60 motion-reduce:hidden" />
            )}
            <span className={`relative h-1.5 w-1.5 rounded-full ${clock.open ? "bg-accent-violet" : "bg-ink/40"}`} />
          </span>
          <span>{clock.open ? openLabel : clock.weekend ? weekendLabel : closedLabel}</span>
          <span className="hidden text-ink/60 sm:inline" aria-hidden="true">
            /
          </span>
          <span className="hidden tabular-nums sm:inline">
            {clock.time} {location}
          </span>
        </>
      )}
    </p>
  );
}

type StudioClock = {
  time: string;
  open: boolean;
  /** Next reply is Monday: Saturday, Sunday, or Friday after closing. */
  weekend: boolean;
};

/** The studio's current time and open/closed status. Null until mounted so
 *  the server and client markup match. */
function useStudioClock() {
  const [value, setValue] = useState<StudioClock | null>(null);

  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23",
      timeZone: TIME_ZONE,
    });

    let last = "";
    const tick = () => {
      const parts = fmt.formatToParts(new Date());
      const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
      const h = Number(get("hour"));
      const day = get("weekday");
      const time = `${get("hour")}:${get("minute")}`;
      const key = `${day} ${time}`;
      if (key === last) return;
      last = key;
      const weekend = day === "Sat" || day === "Sun";
      setValue({
        time,
        open: !weekend && h >= STUDIO_OPEN_HOUR && h < STUDIO_CLOSE_HOUR,
        weekend: weekend || (day === "Fri" && h >= STUDIO_CLOSE_HOUR),
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return value;
}
