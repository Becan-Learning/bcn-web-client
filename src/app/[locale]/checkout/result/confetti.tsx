"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

/* A one-time burst of confetti for the paid result: hand-made, in the palette's own colours (amber, aubergine, walnut), over in about two seconds, and not rendered at all under `prefers-reduced-motion`.

   It is decoration only: `aria-hidden`, `pointer-events-none` and absolutely positioned, so it never takes a click from the button, shifts the layout or delays anything. The pieces are fixed numbers (a golden-angle spread),
   not random ones, so a render is the same on every machine and in tests. When the burst is over the pieces are removed from the page. */

const COLORS = ["bg-highlight", "bg-aubergine-base", "bg-warmth", "bg-aubergine-soft", "bg-pressable"] as const;
const COUNT = 36;
export const CONFETTI_MS = 2200;
const MOVE_TIMES = [0, 0.45, 1];
const FADE_TIMES = [0, 0.08, 0.7, 1];

export const PIECES = Array.from({ length: COUNT }, (_, i) => {
  /* Thrown upward and to the sides: angles between 200° and 340° (the screen's y axis points down). */
  const angle = ((200 + ((i * 137.5) % 140)) * Math.PI) / 180;
  const speed = 150 + ((i * 53) % 130);
  const round = i % 3 === 0;
  return {
    id: i,
    color: COLORS[i % COLORS.length],
    dx: Math.cos(angle) * speed,
    peak: Math.sin(angle) * speed,
    fall: 150 + ((i * 29) % 120),
    spin: ((i * 97) % 720) - 360,
    delay: (i % 6) * 0.02,
    shape: round ? "h-2.5 w-2.5 rounded-pill" : i % 2 === 0 ? "h-3.5 w-2 rounded-sm" : "h-2 w-4 rounded-sm",
  };
});

type Piece = (typeof PIECES)[number];

/** What a piece animates and how. Motion takes `times` per value and wants one entry for each keyframe: three for the movement, and four for the fade, which holds until late and goes out at the end.
    A per-value transition replaces the shared one unless it says `inherit`, so each carries it: without it the values would run at Motion's default duration, not the burst's. */
export function motionOf(piece: Piece) {
  return {
    animate: {
      x: [0, piece.dx * 0.75, piece.dx],
      y: [0, piece.peak, piece.peak + piece.fall],
      opacity: [0, 1, 1, 0],
      rotate: [0, piece.spin * 0.6, piece.spin],
      scale: [0.6, 1, 1],
    },
    transition: {
      duration: CONFETTI_MS / 1000,
      delay: piece.delay,
      ease: "easeOut" as const,
      x: { inherit: true, times: MOVE_TIMES },
      y: { inherit: true, times: MOVE_TIMES },
      rotate: { inherit: true, times: MOVE_TIMES },
      scale: { inherit: true, times: MOVE_TIMES },
      opacity: { inherit: true, times: FADE_TIMES, ease: "linear" as const },
    },
  };
}

export function Confetti() {
  const reduce = useReducedMotion();
  const [over, setOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setOver(true), CONFETTI_MS + 300);
    return () => clearTimeout(timer);
  }, []);
  if (reduce || over) return null;

  return (
    <div aria-hidden="true" data-testid="confetti" className="pointer-events-none absolute inset-x-0 top-12 z-10 flex justify-center">
      {PIECES.map((piece) => {
        const motion_ = motionOf(piece);
        return (
        <motion.span
          key={piece.id}
          className={`absolute block ${piece.color} ${piece.shape}`}
          initial={{ x: 0, y: 0, opacity: 0, rotate: 0, scale: 0.6 }}
          animate={motion_.animate}
          transition={motion_.transition}
        />
        );
      })}
    </div>
  );
}
