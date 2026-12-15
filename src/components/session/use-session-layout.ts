import { useSyncExternalStore } from "react";

/* Which arrangement of the lesson screen is drawn: one decision for the whole screen, and each part takes it and arranges itself by it (`session-layout.tsx`).
   - `compact`: under 64rem wide, or any portrait screen (a portrait tablet): the stage in one column and every control in the bottom bar, and the index
     and chat are two sheets from the bottom. On a portrait tablet the same column is wider in the middle of the screen.
   - `wide`: from 64rem and landscape (a landscape tablet and above): the top bar with its information, the fixed index column, the stage at the engine's ratio,
     and the slides or chat column. From 64rem the width fits the stage column (from the height) and a side column no narrower than 20rem.
   - `board`: the full-screen board: a phone flipped to landscape (short and under 70rem), or with the full-screen button on the stage (`Playing`).
   The `compact` and `wide` queries are the same two CSS variables in `globals.css` (`compact:` and `wide:`), so what is decided here matches what is drawn. The lesson is
   only drawn after the student's tap on the device, so the server snapshot is never seen in the lesson; it is "compact" because the design starts from it. */

export type Arrangement = "compact" | "wide" | "board";

/** All the breakpoints in one place, in the range syntax Tailwind 4 writes its variants in: what JS decides matches what the classes draw at any
    width, even a fractional one from zooming. */
const MEDIA = {
  /** `wide:` in CSS; anything else is `compact:` */
  wide: "(width >= 64rem) and (orientation: landscape)",
  /** A phone flipped to landscape: short and under 70rem (not a tablet or a computer) */
  landscapePhone: "(orientation: landscape) and (height < 30rem) and (width < 70rem)",
} as const;

function current(): Arrangement {
  if (window.matchMedia(MEDIA.landscapePhone).matches) return "board";
  return window.matchMedia(MEDIA.wide).matches ? "wide" : "compact";
}

function subscribe(notify: () => void) {
  const queries = [MEDIA.landscapePhone, MEDIA.wide].map((query) => window.matchMedia(query));
  for (const query of queries) query.addEventListener("change", notify);
  return () => {
    for (const query of queries) query.removeEventListener("change", notify);
  };
}

/** The screen arrangement from its size alone; the board with its button is added by `Playing` */
export function useArrangement(): Arrangement {
  return useSyncExternalStore(subscribe, current, () => "compact");
}
