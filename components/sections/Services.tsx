"use client";

import { useRef, useEffect, useMemo } from "react";
import { gsap, SplitText, registerGsap } from "@/lib/gsap";
import { isTouchDevice, useReducedMotion } from "@/lib/useMediaQuery";
import { usePauseOffscreen } from "@/lib/usePauseOffscreen";
import ServicesBackdrop from "@/components/services/ServicesBackdrop";
import ServiceStack from "@/components/services/stack/ServiceStack";
import WaveLabel from "@/components/ui/WaveLabel";
import { localizeServiceClusters } from "@/components/services/servicesData";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { toDisplayGlyphs } from "@/lib/i18n/displayGlyphs";


// The label settles once it scrolls into view: from a larger scale down to
// its own size. This is the scale it starts from, capped per device so it can
// never overflow the viewport width.
const LABEL_SCALE_START = 2.1;
const LABEL_SETTLE_DURATION = 0.9;
const LABEL_SCALE_VIEWPORT_MARGIN = 24;

export default function Services() {
  const sectionRef = useRef<HTMLElement>(null);
  const labelWrapRef = useRef<HTMLDivElement>(null);
    const labelFlyRef = useRef<HTMLSpanElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const subtitleRef = useRef<HTMLParagraphElement>(null);
  const reducedMotion = useReducedMotion();
  usePauseOffscreen(sectionRef);
  const { dict } = useI18n();
  const clusters = useMemo(() => localizeServiceClusters(dict.services.clusters), [dict]);


  // Where the heading block ends, from the section's top: the backdrop's grid
  // stays clear above it and fades in just below (ServicesBackdrop).
  const headRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const section = sectionRef.current;
    const head = headRef.current;
    if (!section || !head) return;
    const measure = () => {
      const end = head.getBoundingClientRect().bottom - section.getBoundingClientRect().top;
      section.style.setProperty("--head-end", `${Math.round(end)}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(head);
    observer.observe(section);
    measure();
    return () => observer.disconnect();
  }, []);


  useEffect(() => {
    registerGsap();
    let cancelled = false;
    let ctx: gsap.Context | undefined;

    const setup = () => {
      if (cancelled || !titleRef.current || !subtitleRef.current) return;

      ctx = gsap.context(() => {
        if (reducedMotion) {
          gsap.to([titleRef.current, subtitleRef.current], {
            opacity: 1,
            y: 0,
            duration: 0.01,
            scrollTrigger: {
              trigger: titleRef.current,
              start: "top 90%",
              once: true,
            },
          });
          return;
        }

        // Phones skip the blur: a filter on a headline this size is costly.
        const blurs = !isTouchDevice();
        gsap.set(titleRef.current, { opacity: 0, y: 20, ...(blurs && { filter: "blur(14px)" }) });

        const subSplit = SplitText.create(subtitleRef.current!, {
          type: "lines",
          mask: "lines",
          autoSplit: true,
        });
        gsap.set(subSplit.lines, { yPercent: 115, opacity: 0 });

        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: titleRef.current,
            start: "top 82%",
            once: true,
          },
        });
        tl.to(titleRef.current, {
          opacity: 1,
          y: 0,
          ...(blurs && { filter: "blur(0px)" }),
          duration: 1.1,
          ease: "expo.out",
        }).to(
          subSplit.lines,
          {
            yPercent: 0,
            opacity: 1,
            duration: 0.9,
            ease: "expo.out",
            stagger: 0.08,
          },
          "-=0.55",
        );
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

  useEffect(() => {
    registerGsap();
    const wrap = labelWrapRef.current;
    const flyEl = labelFlyRef.current;
    if (!wrap || !flyEl || reducedMotion) return;

    // The desired start scale, capped so it can never push the label wider
    // than the viewport.
    function startScale() {
      const prevTransform = flyEl!.style.transform;
      flyEl!.style.transform = "none";
      const width = flyEl!.getBoundingClientRect().width;
      flyEl!.style.transform = prevTransform;
      const safeWidth = window.innerWidth - LABEL_SCALE_VIEWPORT_MARGIN * 2;
      const maxScale = width > 0 ? safeWidth / width : LABEL_SCALE_START;
      return Math.max(1, Math.min(LABEL_SCALE_START, maxScale));
    }

    let cancelled = false;
    let ctx: gsap.Context | undefined;
    const setup = () => {
      if (cancelled) return;
      ctx = gsap.context(() => {
        gsap.set(flyEl, { scale: startScale() });
        gsap.to(flyEl, {
          scale: 1,
          duration: LABEL_SETTLE_DURATION,
          ease: "expo.out",
          scrollTrigger: {
            trigger: wrap,
            start: "top 85%",
            toggleActions: "play none none reverse",
          },
        });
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

  // The section uses `overflow-clip`, not `overflow-hidden`: a hidden overflow
  // would become the cards' scroll container and break their `position: sticky`.
  return (
    <section
      id="services"
      ref={sectionRef}
      className="relative overflow-clip bg-paper pb-[calc(var(--vh)*7)] pt-[calc(var(--vh)*4)] sm:pb-[calc(var(--vh)*8)] sm:pt-[calc(var(--vh)*14)]"
    >
      <ServicesBackdrop />

      <div className="relative z-10 mx-auto max-w-6xl px-5 sm:px-8">
        <div ref={headRef} className="mb-14 sm:mb-20 lg:mb-24">
          <div ref={labelWrapRef} className="relative mb-5 sm:mb-6">
            <h2
              className="pointer-events-none z-20 mx-auto w-fit text-center font-display text-[clamp(2.25rem,5vw,4.5rem)] font-black uppercase leading-[0.85] tracking-wide text-ink [font-variation-settings:'wght'_900,'CNTR'_0]"
            >
              <span ref={labelFlyRef} className="inline-block" style={{ willChange: "transform" }}>
                <WaveLabel text={toDisplayGlyphs(dict.services.label)} reducedMotion={reducedMotion} />
              </span>
            </h2>
          </div>
          <h3
            ref={titleRef}
            className="services-lava-text mx-auto max-w-4xl text-balance text-center font-display text-[clamp(2.5rem,6.2vw,6rem)] font-black uppercase leading-[0.95] [font-variation-settings:'wght'_800,'CNTR'_0]"
          >
            {toDisplayGlyphs(dict.services.title)}
          </h3>
          <p
            ref={subtitleRef}
            className="mx-auto mt-8 max-w-2xl text-balance text-center text-lg leading-relaxed text-ink/60 sm:text-xl"
          >
            {dict.services.subtitle}
          </p>
        </div>
      </div>

      <div className="relative z-10">
        <ServiceStack clusters={clusters} />
      </div>
    </section>
  );
}
