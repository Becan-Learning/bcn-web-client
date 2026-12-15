"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

/* The words that rotate after «كفاية مذاكرة».

   **Always forward, never back.** The first word is duplicated at the end
   of the reel, so when the reel reaches it, it shows the same word as the
   first one — then the transition is cancelled and the index is reset to
   zero in an invisible jump, because the frames before and after it are
   identical. Without this trick the reel would scroll back up in front of
   the eye, which is the motion we do not want.

   Each word gets one of the identity colors instead of an underline wash —
   the wash moved to «مدرّسك الخصوصي» on the next line, and there is one
   per screen. */

const CYCLE_MS = 2600;
const SLIDE_MS = 800;

/* The cell height is 1.5em, not 1.15: Arabic letters have descenders
   (ي ن ج), and 1.15 clips them at the mask edge, which showed up in the
   screenshot. The extra space also keeps the words apart so they do not
   read as one run. */
const LINE = 1.5;

/* Four colors, by explicit request: violet · brick · red · green.

   Two recorded deviations from the identity:
   - Brick (--warmth) «never carries text» — its contrast is 3.07:1, and it
     passes here only because the headline is large and bold (the
     large-text threshold is 3:1). Shrinking this headline would make it
     fail.
   - Red (--error) is reserved for errors, and the identity text forbids it
     for urgency. */
const TONE = [
  "text-aubergine-mid", // violet — 7.62:1
  "text-warmth", // brick — 3.07:1, large text only
  "text-error", // red — 7.19:1
  "text-success", // green — 5.53:1
];

/* ————— The emoji —————
   At its natural size it measures 82px next to an Arabic letter 60px tall,
   so it overpowers the word and overflows the slide mask by 2px above and
   below, where it gets clipped. At 0.66em it becomes a mark beside the
   word rather than a peer of it, and fits the cell with a margin.

   It is not read aloud (`aria-hidden`): «تضيع وقتك ⏳» would be spoken as
   «تضيع وقتك ساعة رملية» ("hourglass"), which is noise with no meaning. */

export type Word = { word: string; emoji?: string };

export function RotatingWords({ words }: { words: readonly Word[] }) {
  const reduce = useReducedMotion() ?? false;
  const [{ i, animate }, setS] = useState({ i: 0, animate: true });
  const idx = useRef(0);

  /* The invisible jump uses a timer, not onTransitionEnd: that event never
     fires in a hidden browser tab (transitions freeze), so the reel would
     keep scrolling up into the void and never come back. The timer always
     fires. */
  useEffect(() => {
    if (reduce) return;
    let snap = 0;
    const id = window.setInterval(() => {
      const next = idx.current + 1;
      idx.current = next;
      setS({ i: next, animate: true });

      /* We reached the duplicate: after the slide ends we go back to zero
         with no transition — the two frames are identical, so the reset
         is not seen. */
      if (next === words.length) {
        snap = window.setTimeout(() => {
          idx.current = 0;
          setS({ i: 0, animate: false });
        }, SLIDE_MS + 60);
      }
    }, CYCLE_MS);

    return () => {
      window.clearInterval(id);
      window.clearTimeout(snap);
    };
  }, [reduce, words.length]);

  /* Reduced motion: all four as a list — the full message with no rotation */
  if (reduce) {
    return (
      <span>
        {words.map((w, n) => (
          <span key={w.word} className={TONE[n % TONE.length]}>
            {n > 0 ? <span className="text-ink-2"> · </span> : null}
            <Cell {...w} />
          </span>
        ))}
      </span>
    );
  }

  /* The longest word reserves the cell height, even if it wraps in English.
     The reel = the words followed by a copy of the first, so the end
     matches the start. */
  const reel = [...words, words[0]];

  return (
    <span
      className="relative block overflow-hidden"
    >
      <span aria-hidden="true" className="invisible grid" style={{ lineHeight: `${LINE}em` }}>
        {words.map((w) => <span key={w.word} className="col-start-1 row-start-1 flex items-center"><Cell {...w} /></span>)}
      </span>
      <span
        className={`absolute inset-0 ${animate ? "transition-transform duration-[800ms] ease-out" : ""}`}
        style={{ transform: `translateY(${-i * 100}%)` }}
      >
        {reel.map((w, n) => (
          <span
            key={`${w.word}-${n}`}
            aria-hidden={n === i ? undefined : "true"}
            /* The cell centers its word vertically so the descenders have
               room. The opacity fades the outgoing and incoming words
               together, so the word is not cut off at the mask edge but
               dissolves as it rises. The last copy takes the first word's
               color — the two frames are identical, so the jump is not
               seen. */
            className={`flex items-center ${TONE[n % words.length]} ${animate ? "transition-opacity duration-200 ease-out" : ""
              } ${n === i ? "opacity-100" : "opacity-0"}`}
            style={{ height: "100%", lineHeight: `${LINE}em` }}
          >
            <Cell {...w} />
          </span>
        ))}
      </span>
    </span>
  );
}

/** The word and its mark — the mark comes after it in reading order, i.e. to its left in RTL. */
function Cell({ word, emoji }: Word) {
  return (
    <>
      {word}
      {emoji ? (
        <span aria-hidden="true" className="ms-3 inline-block text-[0.66em]">
          {emoji}
        </span>
      ) : null}
    </>
  );
}
