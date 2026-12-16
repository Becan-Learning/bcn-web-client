"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { Lang } from "@becan/player";
import type { ProgressFeed } from "@/lib/session/screen-snapshot";
import { directionOf } from "@/i18n/direction";

/* The stage and what surrounds it in all the screen arrangements: the frame, the spoken text, the topic title, and the progress line. Their sizes and positions come from the arrangement
   (`session-layout.tsx`). */

/** The live stage: one svg element for the whole lesson in which the engine draws, with the tap and pointer handlers on it. */
export type StageHandle = {
  svg: SVGSVGElement;
  handlers: Pick<React.ComponentProps<"div">, "onPointerMove" | "onPointerLeave" | "onClick">;
};

/** Creates the stage element outside React: the engine binds to it once, and the arrangements move it into their frame (`StageFrame`) without recreating the session. */
export function createStageSvg(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  /* For pointer taps only; the screen-reader and keyboard equivalent is the choice buttons in the bar, and the spoken text below it */
  svg.setAttribute("aria-hidden", "true");
  svg.dataset.tour = "stage";
  return svg;
}

/**
 * The stage frame: holds the live stage element (`StageHandle.svg`) while mounted. The frame is the same one in the same place in the tree in every arrangement
 * (`SessionLayout`), so changing the arrangement (flipping the phone, the full-screen board, resizing the window) does not mount a new frame; and if one is mounted (the start of the lesson,
 * or another frame some day) the same element moves into it in the same commit before painting, so the greeting is not replayed and what was drawn is not lost.
 *
 * The size is on the frame, not on the svg: the engine writes `class="bcn-stage"` on it, which wipes any class. The svg is styled with child selectors and its background is the
 * stage color `--c-bg`, which the engine sets on it, so it fills the whole frame behind the centered drawing (`xMidYMid meet`). The tap is computed in screen coordinates,
 * and `tapAt`/`handleTap` know where the drawing sits inside the frame. `children` sit above the stage (the full-screen button) outside the tap area. The frame is the anchor of the
 * «اضغط على السبورة» (Tap the board) step in the first-lesson tour (`data-tour`).
 */
export function StageFrame({ stage, className, children }: { stage: StageHandle; className: string; children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    element.appendChild(stage.svg);
    return () => {
      if (stage.svg.parentNode === element) element.removeChild(stage.svg);
    };
  }, [stage.svg]);
  return (
    <div data-tour="stage" className={`relative overflow-hidden rounded-lg border border-line ${className}`}>
      <div
        ref={host}
        {...stage.handlers}
        className="absolute inset-0 [&>svg]:block [&>svg]:h-full [&>svg]:w-full [&>svg]:bg-[var(--c-bg)]"
      />
      {children}
    </div>
  );
}

/** The spoken text below the stage (on `wide`, on a tablet, and on the full-screen board of either; a phone has none): no line before it is spoken (pattern 2). Two lines are reserved (its height comes from the arrangement) and a longer sentence scrolls inside its place, so
    nothing jumps when it arrives or leaves. */
export function Caption({ text, lang, className, inert }: { text: string; lang: Lang; className: string; inert: boolean }) {
  return (
    <p lang={lang} dir={directionOf(lang)} inert={inert} className={`shrink-0 overflow-y-auto text-center leading-[1.75] text-ink-2 ${className}`}>
      {text}
    </p>
  );
}

/** The student's position and the topic title: the screen's only `h1` (on `wide` it is for the screen reader alone, in `TopBar`). The title is content in the explanation language, and the line
    above it is in the UI language. In the top bar of an upright screen it is one line (`beside` false); in the column beside the Stage it is smaller and wraps. */
export function StageHeading({ kicker, title, lang, beside }: { kicker: ReactNode; title: string; lang: Lang; beside: boolean }) {
  return (
    <div className="min-w-0 max-w-full flex-1">
      <p className="truncate text-xs leading-snug text-ink-2">{kicker}</p>
      <h1
        lang={lang}
        dir={directionOf(lang)}
        title={title}
        className={`font-bold leading-snug tracking-tight text-ink ${beside ? "line-clamp-3 text-[0.9375rem]" : "truncate text-base tablet:text-lg"}`}
      >
        {title}
      </h1>
    </div>
  );
}

/** Where the current clip has reached: a thin line on the bar's top edge (decoration; the state is also said in text beside it). It is written on the element itself every frame
    (`scaleX`, no layout) rather than through React state, so the screen is not re-rendered every frame. */
export function ProgressLine({ feed }: { feed: ProgressFeed }) {
  const line = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const paint = () => {
      const element = line.current;
      if (!element) return;
      const value = feed.get();
      element.style.opacity = value === null ? "0" : "";
      element.style.transform = `scaleX(${value ?? 0})`;
    };
    paint();
    return feed.subscribe(paint);
  }, [feed]);
  return (
    <span
      ref={line}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-ink/70 ltr:origin-left rtl:origin-right"
    />
  );
}
