"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { gsap } from "@/lib/gsap";
import { isTouchDevice, useReducedMotion } from "@/lib/useMediaQuery";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

// The Apps Script web app the form posts to (the script lives in Google Apps
// Script; it expects name, email, message, company and elapsed).
// Set in .env.local and in the host's environment variables.
const ENDPOINT = process.env.NEXT_PUBLIC_CONTACT_FORM_URL ?? "";
const SEND_TIMEOUT_MS = 15000;

type Status = "idle" | "sending" | "sent" | "error" | "limit";

// Labels start where the field's corner curve ends (its 0.9rem radius).
const LABEL = "pl-[0.9rem] font-mono-label text-[0.74rem] text-ink sm:text-[0.82rem]";
// 16px on phones: iOS zooms the page into any smaller field on focus.
const FIELD =
  "w-full rounded-[0.9rem] border border-white bg-white/[0.92] px-4 py-3 text-base text-ink shadow-[inset_0_2px_5px_rgba(13,13,13,0.09),inset_0_-1px_0_rgba(255,255,255,0.9),0_1px_0_rgba(255,255,255,0.85)] outline-none transition-[background-color,border-color,box-shadow] duration-300 ease-art placeholder:text-ink/45 focus:border-ink/30 focus:bg-white focus:shadow-[inset_0_2px_6px_rgba(13,13,13,0.12),inset_0_-1px_0_rgba(255,255,255,0.9),0_0_0_3px_rgba(138,92,255,0.18)] sm:py-3.5 sm:text-base [@media(max-width:639px)_and_(max-height:740px)]:py-2.5";

interface ContactFormProps {
  ref: React.Ref<HTMLDivElement>;
  copy: Dictionary["contact"];
  windowLabel: string;
  onSubmitEnter: () => void;
  onSubmitLeave: () => void;
  /** A message went through: the section celebrates. */
  onSent?: () => void;
  /** The panel's glass, when it's drawn in WebGL (ContactGlass). */
  glass?: React.ReactNode;
}

export default function ContactForm({
  ref,
  copy,
  windowLabel,
  onSubmitEnter,
  onSubmitLeave,
  onSent,
  glass,
}: ContactFormProps) {
  const f = copy.form;
  const [status, setStatus] = useState<Status>("idle");
  // When the form appeared: bots tend to submit within a second or two of
  // loading, people don't. Checked by the script.
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);

  const reducedMotion = useReducedMotion();
  const formRef = useRef<HTMLFormElement>(null);
  const sentRef = useRef<HTMLDivElement>(null);
  // The thank-you note takes the form's height, so the card (and the section
  // around it) doesn't change size between the two.
  const formHeight = useRef<number | null>(null);
  // Which view should play its entrance once React has rendered it.
  const enter = useRef<"sent" | "form" | null>(null);
  const tweens = useRef<gsap.core.Animation[]>([]);
  const track = <T extends gsap.core.Animation>(a: T) => {
    tweens.current.push(a);
    return a;
  };
  useEffect(() => () => tweens.current.forEach((a) => a.kill()), []);
  const blur = (px: number) => (isTouchDevice() ? {} : { filter: `blur(${px}px)` });

  // Success: the fields lift away one after another, then the note comes in.
  const showSent = () => {
    onSent?.();
    const form = formRef.current;
    formHeight.current = form?.offsetHeight ?? null;
    if (reducedMotion || !form) {
      setStatus("sent");
      return;
    }
    track(
      gsap.to(form.querySelectorAll("[data-tile]"), {
        y: -16,
        opacity: 0,
        ...blur(6),
        duration: 0.42,
        ease: "power2.in",
        stagger: 0.06,
        onComplete: () => {
          enter.current = "sent";
          setStatus("sent");
        },
      }),
    );
  };

  // "Send another": the note lifts away, then an empty form comes back in.
  const showForm = () => {
    const sent = sentRef.current;
    if (reducedMotion || !sent) {
      setStatus("idle");
      return;
    }
    track(
      gsap.to(sent.children, {
        y: -12,
        opacity: 0,
        ...blur(4),
        duration: 0.35,
        ease: "power2.in",
        stagger: 0.04,
        onComplete: () => {
          enter.current = "form";
          setStatus("idle");
        },
      }),
    );
  };

  // Entrances, set up before the new view is painted.
  useLayoutEffect(() => {
    if (enter.current === "sent" && status === "sent" && sentRef.current) {
      enter.current = null;
      const el = sentRef.current;
      const q = (sel: string) => el.querySelectorAll<HTMLElement>(sel);
      track(
        gsap
          .timeline()
          .fromTo(q("[data-sent-disc]"), { scale: 0 }, { scale: 1, duration: 0.65, ease: "back.out(1.8)" })
          .fromTo(
            q("[data-sent-ring]"),
            { scale: 1, opacity: 0.85 },
            { scale: 2.6, opacity: 0, duration: 1.2, ease: "power2.out" },
            0.12,
          )
          .fromTo(
            q("[data-sent-check]"),
            { strokeDashoffset: 1 },
            { strokeDashoffset: 0, duration: 0.45, ease: "power2.out" },
            0.32,
          )
          .fromTo(q("[data-sent-title]"), { yPercent: 115 }, { yPercent: 0, duration: 1, ease: "expo.out" }, 0.3)
          .fromTo(
            q("[data-sent-item]"),
            { y: 14, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.8, ease: "expo.out", stagger: 0.08 },
            0.45,
          ),
      );
    } else if (enter.current === "form" && status === "idle" && formRef.current) {
      enter.current = null;
      const form = formRef.current;
      // A fresh form for the timing check, too.
      shownAt.current = Date.now();
      track(
        gsap.fromTo(
          form.querySelectorAll("[data-tile]"),
          { y: 18, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.8,
            ease: "expo.out",
            stagger: 0.07,
            onComplete: () => {
              // Straight back into typing, except on touch, where focusing
              // would throw the keyboard up unasked.
              if (!isTouchDevice()) form.querySelector<HTMLInputElement>("input[name=name]")?.focus({ preventScroll: true });
            },
          },
        ),
      );
    }
  }, [status]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (status === "sending") return;
    const data = new FormData(e.currentTarget);
    const payload = {
      name: String(data.get("name") ?? "").trim(),
      email: String(data.get("email") ?? "").trim(),
      message: String(data.get("message") ?? "").trim(),
      // Honeypot: hidden from people, filled in by bots.
      company: String(data.get("company") ?? ""),
      elapsed: Date.now() - shownAt.current,
      page: window.location.href,
    };
    if (!ENDPOINT) {
      setStatus("error");
      return;
    }

    setStatus("sending");
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), SEND_TIMEOUT_MS);
    try {
      // Sent as text/plain (fetch's default for a string body), which skips
      // the CORS preflight Apps Script can't answer.
      const res = await fetch(ENDPOINT, {
        method: "POST",
        body: JSON.stringify(payload),
        signal: abort.signal,
      });
      const result = (await res.json()) as { ok: boolean; error?: string };
      if (result.ok) {
        // The form unmounts for the thank-you note; "send another" brings
        // it back empty.
        showSent();
      } else {
        setStatus(result.error === "limit" ? "limit" : "error");
      }
    } catch {
      setStatus("error");
    } finally {
      clearTimeout(timer);
    }
  };

  const sending = status === "sending";

  return (
    <div ref={ref} className="glass-panel relative w-full p-2 sm:p-4">
      {glass}
      {/* Window bar */}
      <div className="hidden items-center justify-between px-3 pb-2 pt-2 sm:flex">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-ink/20" />
          <span className="h-2.5 w-2.5 rounded-full bg-ink/20" />
          <span className="h-2.5 w-2.5 rounded-full bg-accent-violet/80" />
        </span>
        <span className="font-mono-label text-[0.74rem] text-ink sm:text-[0.82rem]">{windowLabel}</span>
      </div>

      {status === "sent" ? (
        <div
          ref={sentRef}
          role="status"
          style={formHeight.current ? { minHeight: formHeight.current } : undefined}
          className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center sm:py-14"
        >
          <span className="relative mb-1 flex h-14 w-14 items-center justify-center sm:h-16 sm:w-16" aria-hidden="true">
            <span data-sent-ring className="absolute inset-0 rounded-full border-2 border-accent-violet opacity-0" />
            <span data-sent-disc className="absolute inset-0 rounded-full bg-accent-violet" />
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" className="relative text-ink">
              <path
                data-sent-check
                d="m5 12.5 4.5 4.5L19 7.5"
                pathLength={1}
                strokeDasharray={1}
                strokeDashoffset={0}
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="mask-line -mt-[0.14em] pt-[0.14em]">
            <span
              data-sent-title
              className="block font-display text-[2.2rem] font-bold uppercase leading-none text-ink [font-variation-settings:'wght'_700,'CNTR'_0] sm:text-[2.8rem]"
            >
              {f.sentTitle}
            </span>
          </span>
          <p data-sent-item className="max-w-sm text-balance text-[0.95rem] leading-relaxed text-ink sm:text-base">
            {f.sentBody}
          </p>
          <button
            data-sent-item
            type="button"
            data-cursor="link"
            onClick={showForm}
            className="mt-1 font-mono-label text-[0.74rem] text-ink underline decoration-ink/30 underline-offset-4 transition-colors hover:decoration-ink sm:text-[0.82rem]"
          >
            {f.sendAnother}
          </button>
        </div>
      ) : (
        <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-2 p-1 sm:gap-3 sm:p-2" aria-busy={sending}>
          <div data-tile className="grid grid-cols-2 gap-2 sm:gap-3">
            <label className="flex min-w-0 flex-col gap-1">
              <span className={`max-sm:sr-only ${LABEL}`}>{f.name}</span>
              <input
                name="name"
                type="text"
                required
                maxLength={120}
                autoComplete="name"
                placeholder={f.namePlaceholder}
                className={FIELD}
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span className={`max-sm:sr-only ${LABEL}`}>{f.email}</span>
              <input
                name="email"
                type="email"
                required
                maxLength={200}
                autoComplete="email"
                inputMode="email"
                placeholder={f.emailPlaceholder}
                className={FIELD}
              />
            </label>
          </div>

          <label data-tile className="flex flex-col gap-1">
            <span className={`max-sm:sr-only ${LABEL}`}>{f.message}</span>
            <textarea
              name="message"
              required
              maxLength={5000}
              rows={4}
              placeholder={f.messagePlaceholder}
              className={`${FIELD} h-[7.5rem] resize-none sm:h-[11rem] [@media(max-width:639px)_and_(max-height:740px)]:h-[5.5rem]`}
            />
          </label>

          {/* Honeypot: off-screen and out of the tab order, so only bots fill it. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label>
              Company
              <input name="company" type="text" tabIndex={-1} autoComplete="off" />
            </label>
          </div>

          <div data-tile onMouseEnter={onSubmitEnter} onMouseLeave={onSubmitLeave}>
            <button
              type="submit"
              disabled={sending}
              data-cursor="link"
              className="group relative isolate flex w-full items-center justify-between gap-6 overflow-hidden rounded-[1.15rem] bg-accent-violet py-2 pl-5 pr-2 text-ink transition-[color,transform,opacity] duration-500 ease-art active:scale-[0.98] disabled:opacity-80 sm:py-2.5 sm:pl-7 sm:pr-2.5 sm:hover:text-paper"
            >
              {/* Ink swipe: wipes in from the left on hover. */}
              <span
                aria-hidden="true"
                className="absolute inset-0 -z-10 bg-ink [clip-path:inset(0_100%_0_0)] [transition:clip-path_560ms_cubic-bezier(0.77,0,0.175,1)] sm:group-hover:[clip-path:inset(0_0_0_0)]"
              />
              <span className="font-mono-label text-[0.8rem] sm:text-[0.9rem]">{sending ? f.sending : f.submit}</span>
              <span className="flex h-11 w-11 items-center justify-center rounded-[0.8rem] bg-[#a685ff] transition-[transform,background-color] duration-500 ease-art sm:h-12 sm:w-12 sm:group-hover:-translate-y-px sm:group-hover:translate-x-0.5 sm:group-hover:scale-105 sm:group-hover:bg-paper/10">
                {sending ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-[1.5px] border-current border-t-transparent" aria-hidden="true" />
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </span>
            </button>
          </div>

          <p data-tile className="flex items-center justify-center gap-2 pt-0.5 text-center font-mono-label text-[0.66rem] text-ink sm:text-[0.74rem]">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
              <path d="M12 7.5V12l3 2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {f.replyNote}
          </p>

          <p aria-live="polite" className="min-h-0 text-center text-[0.85rem] leading-snug text-ink empty:hidden">
            {status === "error" ? f.error : status === "limit" ? f.limit : ""}
          </p>
        </form>
      )}
    </div>
  );
}
