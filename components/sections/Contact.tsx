"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { gsap, ScrollTrigger, SplitText, registerGsap } from "@/lib/gsap";
import { contactState } from "@/lib/contactState";
import { isTouchDevice, useReducedMotion } from "@/lib/useMediaQuery";
import { usePauseOffscreen } from "@/lib/usePauseOffscreen";
import { useDeferredMount } from "@/lib/useDeferredMount";
import SceneErrorBoundary from "@/components/three/SceneErrorBoundary";
import TransitionVeil from "@/components/contact/TransitionVeil";
import WaveLabel from "@/components/ui/WaveLabel";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { toDisplayGlyphs } from "@/lib/i18n/displayGlyphs";

const loadContactScene = () => import("@/components/three/ContactScene");
const ContactScene = dynamic(loadContactScene, {
  ssr: false,
  loading: () => null,
});

const EMAIL = "andreinistorbusiness@gmail.com";
const PHONE_DISPLAY = "+40 734 236 074";
const PHONE_HREF = "+40734236074";
const WHATSAPP_HREF = "https://wa.me/40734236074";

// Studio clock: shown in the studio's own time zone, with an "in the studio"
// status during these hours (Mon–Fri).
const TIME_ZONE = "Europe/Bucharest";
const STUDIO_OPEN_HOUR = 9;
const STUDIO_CLOSE_HOUR = 19;

const CONTENT_FADE_FROM = 0.82;

// Headline size: width-driven, but capped by viewport height so the whole
// composition fits one screen on short laptops. Phones get a larger,
// width-led size since the headline has the column to itself there.
const TITLE_SIZE =
  "text-[clamp(2.6rem,min(12vw,8.5vh),4.5rem)] sm:text-[clamp(2.4rem,min(7vw,13vh),8rem)]";

// Phones whose screen is too short for the full stack: these variants
// tighten spacing so the contact window still fits one screen. Very short
// phones (max-height 620px) also drop the studio-status line.
// SHORT  = [@media(max-width:639px)_and_(max-height:740px)]
// TINY   = [@media(max-width:639px)_and_(max-height:620px)]
const LABEL = "font-mono-label text-[0.68rem] text-ink/80 sm:text-[0.76rem]";
const VALUE_BASE =
  "font-display font-bold text-ink [font-variation-settings:'wght'_700,'CNTR'_0] leading-none sm:text-[clamp(1.75rem,2.15vw,2.35rem)]";
const VALUE = `${VALUE_BASE} text-[1.6rem]`;
// The address is ~10.2em wide in Thunder; on phones it scales with the
// viewport so it fits beside the copy chip instead of truncating.
const EMAIL_VALUE = `${VALUE_BASE} text-[min(1.6rem,calc((100vw-9.5rem)/10.5))]`;
const TILE =
  "rounded-[1.15rem] bg-paper/80 px-4 py-3.5 sm:px-6 sm:py-5 [@media(max-width:639px)_and_(max-height:740px)]:py-3";
const TILE_ROW =
  "mt-2.5 flex min-w-0 items-center justify-center gap-3 sm:justify-between [@media(max-width:639px)_and_(max-height:740px)]:mt-1.5";
const CHIP =
  "group/chip relative isolate flex shrink-0 items-center gap-1.5 overflow-hidden rounded-full px-4 py-2.5 [@media(max-width:639px)_and_(max-height:740px)]:py-2 font-mono-label text-[0.66rem] text-ink ring-1 ring-inset ring-ink/30 transition-[color,transform] duration-300 ease-art active:scale-[0.96] sm:hover:text-paper";
const CHIP_FILL =
  "absolute inset-0 -z-10 bg-ink [clip-path:inset(100%_0_0_0)] [transition:clip-path_420ms_cubic-bezier(0.23,1,0.32,1)] sm:group-hover/chip:[clip-path:inset(0_0_0_0)]";
const UNDERLINE =
  "absolute -bottom-1.5 left-0 hidden h-px w-full origin-left scale-x-0 bg-ink transition-transform duration-500 ease-art sm:block sm:group-hover/val:scale-x-100";

const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export default function Contact() {
  const sectionRef = useRef<HTMLElement>(null);
  const sceneWrapRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const titleLineRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const subtitleRef = useRef<HTMLParagraphElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLDivElement>(null);
  const ctaRef = useRef<HTMLDivElement>(null);
  const taglineRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const { dict } = useI18n();
  usePauseOffscreen(sectionRef);
  const sceneMounted = useDeferredMount(sceneWrapRef, { preload: loadContactScene });

  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  // Scroll-linked exit: the content fades, blurs and settles back as the
  // smoke takes over the end of the section.
  useEffect(() => {
    registerGsap();
    const section = sectionRef.current;
    if (!section) return;
    // Blurring the whole content block every scroll frame is too heavy on
    // phones; they keep the fade and scale only.
    const blurs = !isTouchDevice();

    const st = ScrollTrigger.create({
      trigger: section,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        contactState.progress = self.progress;

        const content = contentRef.current;
        if (!content) return;
        const fade = gsap.utils.clamp(0, 1, (self.progress - CONTENT_FADE_FROM) / (1 - CONTENT_FADE_FROM));
        content.style.opacity = String(1 - fade);
        content.style.pointerEvents = fade > 0.6 ? "none" : "";
        if (!reducedMotion) {
          if (blurs) content.style.filter = fade > 0 ? `blur(${fade * 14}px)` : "";
          content.style.transform = fade > 0 ? `scale(${1 - fade * 0.05})` : "";
        }
      },
    });

    return () => {
      st.kill();
      contactState.progress = 0;
      contactState.hoverBoostTarget = 0;
    };
  }, [reducedMotion]);

  // Phones: the pitch is locked to exactly three lines. A hidden copy of the
  // paragraph (same classes, same width, unsplit text) is measured to find
  // the largest font size that still wraps to three lines, and the result is
  // applied inline. Declared before the intro effect so its fonts.ready
  // callback runs first and SplitText splits the already-fitted text.
  const subtitleText = dict.contact.subtitle;
  useEffect(() => {
    const p = subtitleRef.current;
    if (!p) return;
    const mq = window.matchMedia("(max-width: 639px)");
    let cancelled = false;

    // Runs synchronously from every trigger: SplitText (autoSplit) re-splits
    // the pitch on font loads and width changes, and its listeners fire after
    // these (registered earlier / resize precedes ResizeObserver), so the
    // lines are always cut at the fitted size.
    const fit = () => {
      if (cancelled) return;
      if (!mq.matches) {
        p.style.fontSize = "";
        return;
      }
      const width = p.clientWidth;
      if (!width || !p.parentElement) return;

      const probe = document.createElement("p");
      probe.className = p.className;
      probe.setAttribute("aria-hidden", "true");
      // Measured 4% narrower: SplitText's per-word wrappers lay out a hair
      // wider than plain text, which would tip a size fitted to the exact
      // edge into a fourth line.
      probe.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;margin:0;max-width:none;width:${width * 0.96}px`;
      probe.textContent = subtitleText;
      p.parentElement.appendChild(probe);

      const lineCount = (size: number) => {
        probe.style.fontSize = `${size}px`;
        const lh = parseFloat(getComputedStyle(probe).lineHeight) || size * 1.5;
        return Math.round(probe.offsetHeight / lh);
      };
      let lo = 9;
      let hi = 22;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        if (lineCount(mid) <= 3) lo = mid;
        else hi = mid;
      }
      probe.remove();
      p.style.fontSize = `${Math.floor(lo * 10) / 10}px`;
    };
    fit();
    document.fonts?.ready.then(fit);
    document.fonts?.addEventListener("loadingdone", fit);
    window.addEventListener("resize", fit);
    mq.addEventListener("change", fit);
    return () => {
      cancelled = true;
      document.fonts?.removeEventListener("loadingdone", fit);
      window.removeEventListener("resize", fit);
      mq.removeEventListener("change", fit);
    };
  }, [subtitleText]);

  // Intro choreography: top bar, headline lines rising out of their masks,
  // the pitch line by line, then the contact window and its tiles.
  useEffect(() => {
    registerGsap();
    const section = sectionRef.current;
    const lines = titleLineRefs.current.filter((el): el is HTMLSpanElement => el != null);
    const win = windowRef.current;
    const top = topRef.current;
    if (!section || !subtitleRef.current || !win || !top) return;
    const tiles = Array.from(win.querySelectorAll<HTMLElement>("[data-tile]"));
    const intro = [top, clockRef.current].filter((el): el is HTMLDivElement => el != null);

    let cancelled = false;
    let ctx: gsap.Context | undefined;
    const blur = (px: number) => (isTouchDevice() ? {} : { filter: `blur(${px}px)` });

    const setup = () => {
      if (cancelled) return;

      ctx = gsap.context(() => {
        if (reducedMotion) {
          gsap.set([...intro, ...lines, subtitleRef.current, win, ...tiles], {
            opacity: 1,
            y: 0,
            scale: 1,
            filter: "blur(0px)",
          });
          gsap.set(lines, { clearProps: "willChange" });
          return;
        }

        gsap.set(intro, { opacity: 0, y: 12 });
        gsap.set(lines, { yPercent: 115, opacity: 0, scale: 1.06, ...blur(16) });
        const subSplit = SplitText.create(subtitleRef.current!, {
          type: "lines",
          mask: "lines",
          autoSplit: true,
        });
        gsap.set(subSplit.lines, { yPercent: 115, opacity: 0 });
        gsap.set(win, { opacity: 0, y: 60, scale: 0.97, ...blur(10) });
        gsap.set(tiles, { opacity: 0, y: 18 });

        const tl = gsap.timeline({
          scrollTrigger: { trigger: section, start: "top 55%", once: true },
        });
        tl.to(intro, { opacity: 1, y: 0, duration: 0.8, ease: "power2.out", stagger: 0.1 })
          .to(
            lines,
            { yPercent: 0, opacity: 1, scale: 1, ...blur(0), duration: 1.2, ease: "expo.out", stagger: 0.12 },
            "-=0.35",
          )
          .to(subSplit.lines, { yPercent: 0, opacity: 1, duration: 0.9, ease: "expo.out", stagger: 0.07 }, "-=0.75")
          .to(win, { opacity: 1, y: 0, scale: 1, ...blur(0), duration: 1.2, ease: "expo.out" }, "-=1.3")
          .to(tiles, { opacity: 1, y: 0, duration: 0.8, ease: "expo.out", stagger: 0.07 }, "-=0.9")
          .set([...lines, win], { clearProps: "willChange,filter" });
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

  // Signature interaction (fine pointers only): letters near the cursor swing
  // into Thunder's high-contrast form, then ease back to CNTR 0 at rest.
  useEffect(() => {
    if (reducedMotion || isTouchDevice()) return;
    registerGsap();
    const wrap = sceneWrapRef.current;
    const lines = titleLineRefs.current.filter((el): el is HTMLSpanElement => el != null);
    if (!wrap || lines.length === 0) return;

    let cancelled = false;
    let splits: SplitText[] = [];
    let chars: HTMLElement[] = [];
    let cur: number[] = [];
    let radius = 200;
    let raf = 0;
    let px = -1e5;
    let py = -1e5;

    // Each glyph's box is pinned to its resting width so contrast changes
    // never nudge the rest of the line.
    const lock = () => {
      chars.forEach((ch) => {
        ch.style.width = "";
        ch.style.fontVariationSettings = "";
      });
      chars.forEach((ch) => {
        ch.style.width = `${ch.offsetWidth}px`;
      });
      cur = chars.map(() => 0);
      radius = parseFloat(getComputedStyle(lines[0]).fontSize) * 1.7;
    };

    const frame = () => {
      raf = 0;
      const rects = chars.map((ch) => ch.getBoundingClientRect());
      let moving = false;
      rects.forEach((r, i) => {
        const d = Math.hypot(r.left + r.width / 2 - px, r.top + r.height / 2 - py);
        const t = Math.max(0, 1 - d / radius);
        const target = t * t * (3 - 2 * t) * 100;
        const next = cur[i] + (target - cur[i]) * 0.14;
        if (Math.abs(next - cur[i]) > 0.05) moving = true;
        cur[i] = Math.abs(next - target) < 0.05 ? target : next;
      });
      chars.forEach((ch, i) => {
        ch.style.fontVariationSettings = cur[i] > 0.05 ? `'wght' 900, 'CNTR' ${cur[i].toFixed(1)}` : "";
      });
      if (moving) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      px = e.clientX;
      py = e.clientY;
      kick();
    };
    const onLeave = () => {
      px = -1e5;
      py = -1e5;
      kick();
    };
    const onResize = () => lock();

    const setup = () => {
      if (cancelled) return;
      splits = lines.map((line) => SplitText.create(line, { type: "chars" }));
      chars = splits.flatMap((s) => s.chars as HTMLElement[]);
      lock();
      wrap.addEventListener("pointermove", onMove);
      wrap.addEventListener("pointerleave", onLeave);
      window.addEventListener("resize", onResize);
    };

    if (document.fonts?.ready) {
      document.fonts.ready.then(setup);
    } else {
      setup();
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      wrap.removeEventListener("pointermove", onMove);
      wrap.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onResize);
      splits.forEach((s) => s.revert());
    };
  }, [reducedMotion]);

  useEffect(() => {
    registerGsap();
    const tagline = taglineRef.current;
    if (!tagline) return;

    const ctx = gsap.context(() => {
      if (reducedMotion) {
        gsap.set(tagline, { opacity: 1, y: 0 });
        return;
      }
      gsap.set(tagline, { opacity: 0, y: 16 });
      gsap.to(tagline, {
        opacity: 1,
        y: 0,
        duration: 1,
        ease: "power2.out",
        scrollTrigger: { trigger: tagline, start: "top 88%", once: true },
      });
    });

    return () => ctx.revert();
  }, [reducedMotion]);

  // Close the send-via menu on an outside press or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!ctaRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const onCtaEnter = () => {
    contactState.hoverBoostTarget = 1;
  };
  const onCtaLeave = () => {
    contactState.hoverBoostTarget = 0;
  };

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(EMAIL);
    } catch {
      return false;
    }
    setCopied(true);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1800);
    return true;
  };

  const c = dict.contact;
  const subject = encodeURIComponent(c.mailSubject);
  const body = encodeURIComponent(c.mailBody);
  // A bare mailto: does nothing on machines without a default mail app, so
  // the CTA offers the common webmail composers alongside it.
  const sendOptions = [
    {
      key: "gmail",
      label: c.via.gmail,
      href: `https://mail.google.com/mail/?view=cm&fs=1&to=${EMAIL}&su=${subject}&body=${body}`,
      external: true,
    },
    {
      key: "outlook",
      label: c.via.outlook,
      href: `https://outlook.live.com/mail/0/deeplink/compose?to=${EMAIL}&subject=${subject}&body=${body}`,
      external: true,
    },
    { key: "app", label: c.via.app, href: `mailto:${EMAIL}?subject=${subject}&body=${body}`, external: false },
  ];

  // The headline's top padding widens each mask upward so ascenders and
  // accents aren't clipped; the matching negative margin keeps the spacing.
  const titleLine = (i: number) => (
    <span key={i} className={`mask-line -mt-[0.14em] pt-[0.14em] ${TITLE_SIZE}`}>
      <span
        ref={(el) => {
          titleLineRefs.current[i] = el;
        }}
        className="block whitespace-nowrap"
        style={{ willChange: "transform, opacity" }}
      >
        {toDisplayGlyphs(c.titleLines[i] ?? "")}
      </span>
    </span>
  );

  const windowLabel = dict.nav.links.find((l) => l.href === "#contact")?.label ?? "Contact";

  return (
    <section id="contact" ref={sectionRef} className="relative bg-paper">
      <TransitionVeil sectionRef={sectionRef} reducedMotion={reducedMotion} />

      {/* Sized to lvh so it still covers the screen once a mobile toolbar
          collapses; the negative margin keeps its in-flow height at vh, so
          the section's scroll length (and every trigger after it) stays put. */}
      <div
        ref={sceneWrapRef}
        className="sticky top-0 mb-[calc((var(--vh)-var(--lvh))*100)] h-[calc(var(--lvh)*100)] w-full overflow-hidden"
      >
        {sceneMounted && (
          <SceneErrorBoundary
            fallback={
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "radial-gradient(ellipse 70% 55% at 50% 38%, #eee8fb, #f5f3ee 68%)",
                }}
              />
            }
          >
            <ContactScene />
          </SceneErrorBoundary>
        )}

        {/* Paper wash and film grain over the smoke, for print-like depth. */}
        <div
          className="pointer-events-none absolute inset-0 z-10"
          aria-hidden="true"
          style={{
            background:
              "radial-gradient(120% 90% at 50% 45%, rgba(245,243,238,0) 40%, rgba(245,243,238,0.55) 100%)",
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 z-10 opacity-[0.07] mix-blend-multiply"
          aria-hidden="true"
          style={{ backgroundImage: GRAIN }}
        />

        <div
          ref={contentRef}
          className="relative z-20 h-full w-full"
          style={{ willChange: "opacity, transform" }}
        >
          <div className="relative mx-auto flex h-full w-full max-w-[92rem] flex-col px-5 pb-5 pt-[5rem] sm:px-10 sm:pb-8 sm:pt-24 lg:px-16 lg:pb-10">
            <div className="grid flex-1 grid-cols-1 content-center gap-6 [@media(max-width:639px)_and_(max-height:740px)]:gap-4 sm:gap-10 lg:grid-cols-12 lg:items-center lg:gap-10">
              {/* Left: the full headline and the pitch. */}
              <div className="min-w-0 text-center sm:text-left lg:col-span-7">
                <div ref={topRef} className="mb-4 [@media(max-width:639px)_and_(max-height:740px)]:mb-3 sm:mb-6">
                  <p className="inline-flex items-center gap-2 rounded-full bg-surface/85 px-4 py-2 font-mono-label text-[0.66rem] text-ink shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_6px_20px_-10px_rgba(60,35,130,0.25)] sm:text-[0.74rem]">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent-violet" aria-hidden="true" />
                    <WaveLabel text={c.eyebrow} reducedMotion={reducedMotion} />
                  </p>
                </div>
                <h2 className="font-display font-black uppercase leading-[0.9] text-ink [font-variation-settings:'wght'_900,'CNTR'_0]">
                  {c.titleLines.map((_, i) => titleLine(i))}
                </h2>
                <p
                  ref={subtitleRef}
                  className="mx-auto mt-4 max-w-xl text-pretty text-[1.02rem] font-medium leading-relaxed text-ink [@media(max-width:639px)_and_(max-height:740px)]:mt-3 [@media(max-width:639px)_and_(max-height:740px)]:leading-snug sm:mx-0 sm:mt-7 sm:text-xl lg:text-[clamp(1.2rem,1.45vw,1.45rem)]"
                >
                  {c.subtitle}
                </p>
              </div>

              {/* Right: the contact window. A white core seated in a soft
                  tray, with the CTA docked at its foot. */}
              <div className="flex min-w-0 flex-col gap-4 sm:gap-6 lg:col-span-5 lg:col-start-8">
              <StudioClock
                ref={clockRef}
                label={c.card.localTime}
                location={c.card.location}
                openLabel={c.card.open}
                closedLabel={c.card.closed}
                weekendLabel={c.card.weekend}
              />
              <div
                ref={windowRef}
                className="w-full rounded-[2rem] bg-surface/45 p-1.5 shadow-[0_50px_100px_-50px_rgba(60,35,130,0.35)] sm:p-2"
              >
                <div className="rounded-[calc(2rem-0.375rem)] bg-surface sm:rounded-[calc(2rem-0.5rem)] shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_2px_6px_-2px_rgba(60,35,130,0.08)]">
                  {/* Window bar */}
                  <div className="hidden items-center justify-between px-6 pb-1 pt-5 sm:flex">
                    <span className="flex gap-1.5" aria-hidden="true">
                      <span className="h-2.5 w-2.5 rounded-full bg-ink/20" />
                      <span className="h-2.5 w-2.5 rounded-full bg-ink/20" />
                      <span className="h-2.5 w-2.5 rounded-full bg-accent-violet/80" />
                    </span>
                    <span className="font-mono-label text-[0.7rem] text-ink/75">{windowLabel}</span>
                  </div>

                  <div className="flex flex-col gap-1.5 p-1.5 sm:gap-2 sm:p-3">
                    <div data-tile className={TILE}>
                      <p className={`text-center sm:text-left ${LABEL}`}>{c.card.email}</p>
                      <div className={TILE_ROW}>
                        <a href={`mailto:${EMAIL}`} data-cursor="link" className={`group/val relative min-w-0 truncate lowercase ${EMAIL_VALUE}`}>
                          {EMAIL}
                          <span className={UNDERLINE} />
                        </a>
                        {/* Icon-only on phones so the address keeps the row. */}
                        <button type="button" onClick={copyEmail} aria-label={c.card.copyLabel} data-cursor="link" className={`${CHIP} max-sm:px-3`}>
                          <span className={CHIP_FILL} aria-hidden="true" />
                          <CopyGlyph done={copied} />
                          <span aria-live="polite" className="max-sm:sr-only">{copied ? c.card.copied : c.card.copy}</span>
                        </button>
                      </div>
                    </div>

                    <div data-tile className={TILE}>
                      <p className={`text-center sm:text-left ${LABEL}`}>{c.card.phone}</p>
                      <div className={TILE_ROW}>
                        <a href={`tel:${PHONE_HREF}`} data-cursor="link" className={`group/val relative whitespace-nowrap ${VALUE}`}>
                          {PHONE_DISPLAY}
                          <span className={UNDERLINE} />
                        </a>
                        <a href={WHATSAPP_HREF} target="_blank" rel="noopener noreferrer" data-cursor="link" className={CHIP}>
                          <span className={CHIP_FILL} aria-hidden="true" />
                          {c.card.whatsapp}
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path d="M7 17 17 7M8.5 7H17v8.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </a>
                      </div>
                    </div>

                    {/* Hidden on phones: the pitch above already promises a reply within a day. */}
                    <div data-tile className={`hidden items-center sm:flex sm:justify-between sm:gap-3 ${TILE}`}>
                      <p className={LABEL}>{c.card.response}</p>
                      <p className={VALUE}>{toDisplayGlyphs(c.card.responseValue)}</p>
                    </div>

                    <div
                      data-tile
                      ref={ctaRef}
                      className="relative"
                      onMouseEnter={onCtaEnter}
                      onMouseLeave={onCtaLeave}
                    >
                      {/* Send-via menu: opens upward from the button. */}
                      <div
                        id="contact-send-menu"
                        role="menu"
                        aria-label={c.via.label}
                        inert={!menuOpen}
                        className={`absolute bottom-full left-0 z-30 mb-2 w-full origin-bottom rounded-[1.4rem] bg-ink p-1.5 text-paper shadow-[0_30px_60px_-25px_rgba(30,15,70,0.55)] ${
                          menuOpen
                            ? "translate-y-0 scale-100 opacity-100 [transition:opacity_220ms_cubic-bezier(0.23,1,0.32,1),transform_220ms_cubic-bezier(0.23,1,0.32,1)]"
                            : "pointer-events-none translate-y-1.5 scale-[0.96] opacity-0 [transition:opacity_140ms_ease-out,transform_140ms_ease-out]"
                        }`}
                      >
                        <p className="px-3.5 pb-2 pt-2.5 font-mono-label text-[0.6rem] text-paper/50">{c.via.label}</p>
                        {sendOptions.map((opt) => (
                          <a
                            key={opt.key}
                            role="menuitem"
                            href={opt.href}
                            target={opt.external ? "_blank" : undefined}
                            rel={opt.external ? "noopener noreferrer" : undefined}
                            data-cursor="link"
                            onClick={() => setMenuOpen(false)}
                            className="group/item flex items-center justify-between rounded-[1rem] px-3.5 py-3 text-[0.95rem] font-medium transition-colors duration-200 ease-out sm:hover:bg-paper/10"
                          >
                            {opt.label}
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-paper/50 transition-transform duration-300 ease-art sm:group-hover/item:-translate-y-px sm:group-hover/item:translate-x-0.5 sm:group-hover/item:text-paper">
                              <path d="M7 17 17 7M8.5 7H17v8.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </a>
                        ))}
                        <button
                          type="button"
                          role="menuitem"
                          data-cursor="link"
                          onClick={async () => {
                            if (await copyEmail()) setTimeout(() => setMenuOpen(false), 700);
                          }}
                          className="flex w-full items-center justify-between rounded-[1rem] px-3.5 py-3 text-left text-[0.95rem] font-medium transition-colors duration-200 ease-out sm:hover:bg-paper/10"
                        >
                          {copied ? c.card.copied : c.via.copy}
                          <CopyGlyph done={copied} className="text-paper/50" />
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                        aria-controls="contact-send-menu"
                        data-cursor="link"
                        onClick={() => setMenuOpen((o) => !o)}
                        className="group relative isolate flex w-full items-center justify-between gap-6 overflow-hidden rounded-[1.15rem] bg-accent-violet py-2.5 pl-5 pr-2.5 text-ink transition-[color,transform] duration-500 ease-art active:scale-[0.98] sm:pl-7 sm:hover:text-paper"
                      >
                        {/* Ink swipe: wipes in from the left on hover. */}
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 -z-10 bg-ink [clip-path:inset(0_100%_0_0)] [transition:clip-path_560ms_cubic-bezier(0.77,0,0.175,1)] sm:group-hover:[clip-path:inset(0_0_0_0)]"
                        />
                        <span className="font-mono-label text-[0.8rem] sm:text-[0.9rem]">{c.cta}</span>
                        <span className="flex h-12 w-12 items-center justify-center rounded-[0.8rem] bg-[#a685ff] transition-[transform,background-color] duration-500 ease-art sm:group-hover:-translate-y-px sm:group-hover:translate-x-0.5 sm:group-hover:scale-105 sm:group-hover:bg-paper/10">
                          <svg
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                            className={`transition-transform duration-300 ease-art ${menuOpen ? "-rotate-90" : ""}`}
                          >
                            <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="h-[calc(var(--vh)*55)] sm:h-[calc(var(--vh)*70)]" aria-hidden="true" />

      <div className="relative z-20 flex flex-col items-center px-5 pb-[calc(var(--vh)*14)] text-center sm:px-8 sm:pb-[calc(var(--vh)*18)]">
        <div ref={taglineRef} className="flex items-center gap-2.5">
          <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent-violet" />
          <span className="font-mono-label text-xs text-ink/60 sm:text-sm">
            {dict.contact.availability}
          </span>
        </div>
      </div>
    </section>
  );
}

/** Studio clock above the contact window: clearly the studio's time (not
 *  the visitor's), with an in-the-studio / off-hours status. */
function StudioClock({
  ref,
  label,
  location,
  openLabel,
  closedLabel,
  weekendLabel,
}: {
  ref: React.Ref<HTMLDivElement>;
  label: string;
  location: string;
  openLabel: string;
  closedLabel: string;
  weekendLabel: string;
}) {
  const clock = useStudioClock();
  return (
    <div ref={ref} className="flex items-center justify-center gap-3.5 px-1 sm:justify-end sm:gap-5 [@media(max-width:639px)_and_(max-height:620px)]:hidden">
      {/* Phones keep only the availability line; the label, digital time and
          face show from sm up. */}
      <div className="text-center leading-tight sm:text-right">
        <p className="hidden font-mono-label text-[0.64rem] text-ink/80 sm:block sm:text-[0.76rem]">{label}</p>
        <p className="mt-1.5 hidden items-center justify-end gap-2.5 sm:flex sm:gap-3">
          <span className="font-mono-label text-[0.64rem] text-ink/80 sm:text-[0.76rem]">
            {location}
            {clock?.offset ? ` · ${clock.offset}` : ""}
          </span>
          <span className="font-display text-[2.1rem] leading-none tabular-nums text-ink [font-variation-settings:'wght'_300,'CNTR'_0] sm:text-[3.2rem]">
            {clock?.time ?? "--:--"}
          </span>
        </p>
        <p className="flex min-h-4 items-center justify-center gap-2 text-center font-mono-label sm:mt-1.5 sm:justify-end text-[0.62rem] text-ink/85 sm:text-[0.72rem]">
          {clock && (
            <>
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                {clock.open && (
                  <span className="absolute inset-0 animate-ping rounded-full bg-accent-violet/60 motion-reduce:hidden" />
                )}
                <span className={`relative h-1.5 w-1.5 rounded-full ${clock.open ? "bg-accent-violet" : "bg-ink/40"}`} />
              </span>
              {clock.open ? openLabel : clock.weekend ? weekendLabel : closedLabel}
            </>
          )}
        </p>
      </div>
      {/* Explicit size matching the three text rows (~75px / ~94px): an
          unsized SVG defaults to 300px wide and blows the row up. */}
      <ClockFace clock={clock} className="hidden sm:block sm:h-[5.9rem] sm:w-[5.9rem]" />
    </div>
  );
}

type StudioClock = {
  h: number;
  m: number;
  s: number;
  time: string;
  offset: string;
  open: boolean;
  /** Next reply is Monday: Saturday, Sunday, or Friday after closing. */
  weekend: boolean;
};

/** Minimal analog face showing the studio's time. Hands tick each second. */
function ClockFace({ clock, className }: { clock: StudioClock | null; className?: string }) {
  const hourDeg = clock ? ((clock.h % 12) + clock.m / 60) * 30 : 0;
  const minDeg = clock ? (clock.m + clock.s / 60) * 6 : 0;
  const secDeg = clock ? clock.s * 6 : 0;

  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`shrink-0 transition-opacity duration-700 ${clock ? "opacity-100" : "opacity-0"} ${className ?? ""}`}
    >
      <circle cx="50" cy="50" r="48" fill="#ffffff" fillOpacity="0.85" stroke="#0d0d0d" strokeOpacity="0.14" strokeWidth="1.5" />
      {Array.from({ length: 12 }, (_, i) => (
          <line
            key={i}
            x1="50"
            y1={i % 3 === 0 ? 9 : 10}
            x2="50"
            y2={i % 3 === 0 ? 17 : 13}
            stroke="#0d0d0d"
            strokeOpacity={i % 3 === 0 ? 0.7 : 0.25}
            strokeWidth={i % 3 === 0 ? 2.2 : 1.4}
            strokeLinecap="round"
            transform={`rotate(${i * 30} 50 50)`}
          />
        ))}
      <line x1="50" y1="50" x2="50" y2="28" stroke="#0d0d0d" strokeWidth="4.5" strokeLinecap="round" transform={`rotate(${hourDeg} 50 50)`} />
      <line x1="50" y1="50" x2="50" y2="15" stroke="#0d0d0d" strokeWidth="3" strokeLinecap="round" transform={`rotate(${minDeg} 50 50)`} />
      <line x1="50" y1="58" x2="50" y2="13" stroke="#8a5cff" strokeWidth="1.4" strokeLinecap="round" transform={`rotate(${secDeg} 50 50)`} />
      <circle cx="50" cy="50" r="3.5" fill="#8a5cff" />
    </svg>
  );
}

function CopyGlyph({ done, className }: { done: boolean; className?: string }) {
  return done ? (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M15.5 8.5V6.5a2.5 2.5 0 0 0-2.5-2.5H6.5A2.5 2.5 0 0 0 4 6.5V13a2.5 2.5 0 0 0 2.5 2.5h2" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/** The studio's current time, GMT offset and open/closed status, ticking
 *  every second. Null until mounted so the server and client markup match. */
function useStudioClock() {
  const [value, setValue] = useState<StudioClock | null>(null);

  useEffect(() => {
    const base: Intl.DateTimeFormatOptions = {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
      hourCycle: "h23",
      timeZone: TIME_ZONE,
    };
    let fmt: Intl.DateTimeFormat;
    try {
      fmt = new Intl.DateTimeFormat("en-GB", { ...base, timeZoneName: "shortOffset" });
    } catch {
      // Older Safari lacks "shortOffset"; show the time without the offset.
      fmt = new Intl.DateTimeFormat("en-GB", base);
    }

    const tick = () => {
      const parts = fmt.formatToParts(new Date());
      const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
      const h = Number(get("hour"));
      const m = Number(get("minute"));
      const s = Number(get("second"));
      const day = get("weekday");
      const weekend = day === "Sat" || day === "Sun";
      setValue({
        h,
        m,
        s,
        time: `${get("hour")}:${get("minute")}`,
        offset: get("timeZoneName"),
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
