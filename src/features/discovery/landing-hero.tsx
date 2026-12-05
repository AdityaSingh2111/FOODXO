// src/features/discovery/landing-hero.tsx
// Accessible 3-slide crossfade hero slideshow with strict LCP Slide-1 isolation and CLS=0 height locking.
"use client";

import { Pause, Play, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import { buttonVariants } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { usePrefersReducedMotion } from "@/lib/utils/viewport";

import { getDefaultHeroSlides, pickSlideImageSrc } from "./hero-slides";

import type { HeroSlide, LandingLocalityPill } from "./hero-slides";

export type { LandingLocalityPill };

const [sub, getT, getF] = [() => () => {}, () => true, () => false];
const CTRL =
  "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const PILL =
  "inline-flex items-center gap-1.5 rounded-[var(--badge-radius)] border bg-stone-900/80 py-1 text-xs font-semibold";
const PRI_CTA = cn(buttonVariants({ size: "md" }), "sm:min-h-[var(--btn-height-lg)] sm:px-5");
const SEC_CTA = cn(
  buttonVariants({ variant: "ghost", size: "md" }),
  "border border-white/45 bg-stone-950/75 text-white hover:bg-stone-900/90 hover:text-white sm:min-h-[var(--btn-height-lg)] sm:px-5"
);
const TITLE_CLS =
  "font-display text-2xl leading-[1.14] font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl lg:leading-[1.08]";
const SUB_CLS = "max-w-xl text-sm leading-relaxed text-stone-100 sm:text-base";
const CTA_ROW = "flex flex-wrap items-center gap-2.5 pt-0.5";
const FADE =
  "absolute inset-0 transition-opacity duration-700 ease-out motion-reduce:transition-none";
const SLIDE_ON = `${FADE} pointer-events-auto z-[1] opacity-100`;
const SLIDE_OFF = `${FADE} pointer-events-none z-0 opacity-0`;
const DOT = "h-2 rounded-full transition-all duration-300 motion-reduce:transition-none";
const DOT_ON = `${DOT} w-6 bg-white`;
const DOT_OFF = `${DOT} w-2 bg-white/55 hover:bg-white/85`;

/** Props for `HeroSlideshow` and backward-compatible `LandingHero`. */
export interface HeroSlideshowProps {
  readonly localities?: readonly LandingLocalityPill[] | undefined;
  readonly activeKitchenCount?: number | undefined;
  readonly slides?: readonly HeroSlide[] | undefined;
  readonly slideImageOverrides?: readonly (string | null | undefined)[] | undefined;
  readonly autoAdvanceMs?: number | undefined;
}

export type LandingHeroProps = HeroSlideshowProps;

/** Accessible 3-slide homepage hero slideshow with LCP Slide 1 isolation and CLS=0 fixed height. */
export function HeroSlideshow({
  activeKitchenCount,
  slides,
  slideImageOverrides,
  autoAdvanceMs = 6_000,
}: HeroSlideshowProps) {
  // Defer Slides 2 & 3 until client hydration so initial HTML and preload stay focused on Slide 1 LCP.
  const hydrated = useSyncExternalStore(sub, getT, getF);
  const prefersReducedMotion = usePrefersReducedMotion();
  const resolvedSlides = slides?.length ? slides : getDefaultHeroSlides(slideImageOverrides);
  const slideCount = resolvedSlides.length;

  const [activeIndex, setActiveIndex] = useState(0);
  const [pauseFlags, setPauseFlags] = useState({ user: false, hover: false, focus: false });
  const [failedUrls, setFailedUrls] = useState<Readonly<Record<string, true>>>({});

  const safeIndex = slideCount > 0 ? activeIndex % slideCount : 0;
  const isPaused = pauseFlags.user || prefersReducedMotion;
  const autoPlaying =
    hydrated && slideCount > 1 && !isPaused && !pauseFlags.hover && !pauseFlags.focus;

  useEffect(() => {
    if (!autoPlaying) return;
    const id = window.setInterval(() => setActiveIndex((p) => (p + 1) % slideCount), autoAdvanceMs);
    return () => window.clearInterval(id);
  }, [autoPlaying, slideCount, autoAdvanceMs]);

  const visibleSlides = hydrated ? resolvedSlides : resolvedSlides.slice(0, 1);
  const markFailed = (src: string) => setFailedUrls((p) => (p[src] ? p : { ...p, [src]: true }));
  const setFlag = (key: "user" | "hover" | "focus", val: boolean) =>
    setPauseFlags((p) => (p[key] === val ? p : { ...p, [key]: val }));
  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (slideCount <= 1) return;
    if (e.key === "ArrowRight") setActiveIndex((p) => (p + 1) % slideCount);
    else if (e.key === "ArrowLeft") setActiveIndex((p) => (p - 1 + slideCount) % slideCount);
  };
  const ToggleIcon = isPaused ? Play : Pause;
  const liveLabel =
    activeKitchenCount === undefined
      ? null
      : activeKitchenCount > 0
        ? `${activeKitchenCount} ${activeKitchenCount === 1 ? "home kitchen" : "home kitchens"} cooking`
        : "Cooked Fresh Daily";

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured homestyle kitchens, daily tiffins, and verified chefs"
      onMouseEnter={() => setFlag("hover", true)}
      onMouseLeave={() => setFlag("hover", false)}
      onFocusCapture={() => setFlag("focus", true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFlag("focus", false);
      }}
      onKeyDown={onKeyDown}
      className="relative isolate h-[420px] w-full overflow-hidden rounded-2xl bg-stone-950 shadow-[var(--shadow-sm)] sm:h-[480px] lg:h-[520px]"
    >
      {visibleSlides.map((slide, index) => {
        const isFirst = index === 0;
        const isActive = index === safeIndex;
        const Heading = isFirst ? "h1" : "h2";
        const src = pickSlideImageSrc(slide, failedUrls);
        const hCls = isFirst ? `${TITLE_CLS} hero-enter hero-enter-delay-1` : TITLE_CLS;

        return (
          <div
            key={slide.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`Slide ${index + 1} of ${slideCount}: ${slide.title}`}
            aria-hidden={!isActive}
            className={isActive ? SLIDE_ON : SLIDE_OFF}
          >
            {src ? (
              <Image
                unoptimized
                fill
                priority={isFirst}
                loading={isFirst ? "eager" : "lazy"}
                fetchPriority={isFirst ? "high" : "low"}
                decoding={isFirst ? "sync" : "async"}
                src={src}
                alt={slide.imageAlt}
                sizes="(max-width: 1280px) 100vw, 1280px"
                className="object-cover"
                onError={() => markFailed(src)}
              />
            ) : null}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-stone-950/95 via-stone-950/80 to-stone-950/30"
            >
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/45 to-stone-950/20" />
            </div>
            <div className="relative z-[2] flex h-full max-w-2xl flex-col justify-center gap-3 p-5 pb-16 sm:gap-4 sm:p-8 sm:pb-20 lg:p-12 lg:pb-20">
              <div className={`flex flex-wrap items-center gap-2 ${isFirst ? "hero-enter" : ""}`}>
                <span className={`${PILL} border-white/25 px-3 text-white`}>
                  <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
                  <span>{slide.badge}</span>
                </span>
                {isFirst && liveLabel ? (
                  <span className={`${PILL} border-emerald-400/35 px-2.5 text-emerald-200`}>
                    {liveLabel}
                  </span>
                ) : null}
              </div>
              <Heading className={hCls}>{slide.title}</Heading>
              <p className={isFirst ? `${SUB_CLS} hero-enter hero-enter-delay-2` : SUB_CLS}>
                {slide.subtitle}
              </p>
              <div className={isFirst ? `${CTA_ROW} hero-enter hero-enter-delay-3` : CTA_ROW}>
                {[slide.primaryCta, slide.secondaryCta].map((cta, ctaIdx) => (
                  <Link
                    key={cta.href + cta.label}
                    href={cta.href}
                    tabIndex={isActive ? 0 : -1}
                    className={ctaIdx === 0 ? PRI_CTA : SEC_CTA}
                  >
                    {cta.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        );
      })}

      {hydrated && slideCount > 1 ? (
        <div className="absolute inset-x-0 bottom-3 z-[3] flex items-center justify-between px-4 sm:bottom-4 sm:px-8 lg:px-12">
          <div role="group" aria-label="Slide pagination" className="flex items-center gap-1">
            {resolvedSlides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                aria-label={`Go to slide ${index + 1}`}
                aria-current={index === safeIndex ? "true" : undefined}
                onClick={() => setActiveIndex(index)}
                className={CTRL}
              >
                <span aria-hidden="true" className={index === safeIndex ? DOT_ON : DOT_OFF} />
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={isPaused ? "Play slideshow" : "Pause slideshow"}
            aria-pressed={pauseFlags.user}
            onClick={() => setFlag("user", !pauseFlags.user)}
            className={`${CTRL} border border-white/35 bg-stone-950/80 text-white hover:bg-stone-900`}
          >
            <ToggleIcon aria-hidden="true" className="size-4" />
          </button>
        </div>
      ) : null}

      <div className="sr-only" aria-live={autoPlaying ? "off" : "polite"} aria-atomic="true">
        {`Showing slide ${safeIndex + 1} of ${slideCount}: ${resolvedSlides[safeIndex]?.badge ?? ""}`}
      </div>
    </section>
  );
}

/** Backward-compatible landing hero export delegating directly to `HeroSlideshow`. */
export function LandingHero(props: LandingHeroProps) {
  return <HeroSlideshow {...props} />;
}
