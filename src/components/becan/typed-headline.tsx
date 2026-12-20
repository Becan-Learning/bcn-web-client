"use client";

import { useLocale } from "next-intl";
import { useEffect } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { HighlightSvg, highlightBox } from "./kit";

/* The headline is typed as if it were a message, then the brush highlight is drawn under the word.

   It is revealed by clipping, not by showing the letters one at a time: Arabic script is connected,
   and hiding a letter breaks its join with its neighbor. The clip starts from the start of the line according to
   the interface language and keeps the joins intact.

   Everything is driven by two motion values, not React state — so there is no re-render while
   playing and no state update inside the effect. */

/* The size is an option, not a class stacked on top of the base classes: passing
   `text-4xl` in className does not beat the `xl:text-7xl` written here —
   the winner is Tailwind's order, not the string's order, so the headline comes out at its
   larger size and overflows its container. (docs/STATE.md, pitfall 13.) */
const HEADLINE_SIZE = {
  page: "text-5xl md:text-6xl xl:text-7xl",
  card: "text-3xl md:text-4xl",
  /* A long celebratory line beside the face (the paid result): the page size wraps its last word alone onto a second line at 1280px in Arabic, and `text-balance` keeps a wrap at 390 and 768px from leaving one word alone. */
  result: "text-4xl text-balance md:text-5xl xl:text-6xl",
} as const;

export function TypedHeadline({
  prefix,
  word,
  suffix,
  className = "",
  size = "page",
}: {
  prefix: string;
  word: string;
  suffix?: string;
  className?: string;
  size?: keyof typeof HEADLINE_SIZE;
}) {
  const arabic = useLocale() === "ar";
  const reduce = useReducedMotion();

  const typing = useMotionValue(0);
  const drawing = useMotionValue(0);

  /* At 1 the clip is removed entirely; otherwise it would clip the part of the highlight that extends past the word's edge */
  const clipPath = useTransform(typing, (p) =>
    p >= 1
      ? "none"
      : arabic
        ? `inset(0 0 0 ${(1 - p) * 100}%)`
        : `inset(0 ${(1 - p) * 100}% 0 0)`,
  );
  const caretStart = useTransform(typing, (p) => `${p * 100}%`);
  const caretOpacity = useTransform(typing, (p) => (p >= 1 ? 0 : 1));

  const chars = prefix.length + word.length + (suffix?.length ?? 0);
  const duration = Math.max(0.7, chars * 0.11);

  useEffect(() => {
    if (reduce) {
      typing.set(1);
      drawing.set(1);
      return;
    }
    const type = animate(typing, 1, { duration, ease: "linear" });
    const draw = animate(drawing, 1, {
      duration: 0.45,
      delay: duration,
      ease: [0.2, 0.7, 0.3, 1],
    });
    return () => {
      type.stop();
      draw.stop();
    };
  }, [reduce, typing, drawing, duration]);

  return (
    <h1
      className={`font-display leading-tight font-bold text-ink ${HEADLINE_SIZE[size]} ${className}`}
    >
      <motion.span className="relative inline-block" style={{ clipPath }}>
        <span className="relative z-10">{prefix}</span>{" "}
        <span className="relative isolate inline-block">
          <motion.span
            aria-hidden="true"
            className={`${highlightBox} rtl:origin-right ltr:origin-left`}
            style={{ scaleX: drawing, opacity: drawing }}
          >
            <HighlightSvg />
          </motion.span>
          <span className="relative z-10">{word}</span>
        </span>
        {suffix ? <span className="relative z-10">{suffix}</span> : null}
        {/* The typing cursor — it moves with the clip edge, then disappears */}
        <motion.span
          aria-hidden="true"
          className="absolute top-[0.18em] bottom-[0.12em] z-20 w-[3px] rounded-pill bg-ink"
          style={{ insetInlineStart: caretStart, opacity: caretOpacity }}
        />
      </motion.span>
    </h1>
  );
}
