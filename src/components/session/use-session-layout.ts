import { useSyncExternalStore } from "react";

/* Which layout of the lesson screen is drawn: one decision for the whole screen, from the viewport's shape and height, and each part takes it and arranges itself by it
   (`session-layout.tsx`, `src/styles/session-layout.css`). Five layout classes, and the full-screen board on top of them:

   - `wide`: landscape, at least 560px high or at least 1120px wide (a laptop window is short when the system scales it, and stays a computer): the outline column, the Stage sized by the height, and the slides rail (or the chat) beside it.
   - `tablet`: portrait, at least 600px wide: the Stage at the full width, the spoken text, the slides strip and the dock.
   - `phone`: portrait, narrower than 600px and at least 600px high: the Stage at the full width, the slides strip and the bottom bar.
   - `short-phone`: the same but under 600px high (a small phone, or the browser's bars on screen): the strip is a one-line bar that opens a sheet.
   - `phone-landscape`: landscape under 560px high and narrower than 1120px (a phone on its side is under 1000px wide): the Stage at the full height between two columns.
   - `board`: the full-screen board, only from its button on the Stage (`Playing`). Turning a phone on its side gives `phone-landscape`, not the board.

   The same five queries are the CSS variants of the same names in `globals.css`, so what is decided here matches what is drawn; a test holds the two together at every size around
   the breakpoints. The lesson is only drawn after the student's tap on the device, so the server snapshot is never seen in the lesson; it is `phone` because the design starts from it. */

export type LayoutClass = "wide" | "tablet" | "phone" | "short-phone" | "phone-landscape";
export type Arrangement = LayoutClass | "board";

/** The breakpoints in one place, in the range syntax Tailwind 4 writes its variants in: what JS decides matches what the classes draw at any size, even a fractional one from zooming.
    Every viewport matches exactly one (560px is 35rem, 600px is 37.5rem, 1120px is 70rem). The "or" in `wide` is a comma-separated list and not a nested `or`, so a nested rule compiles to a form every browser reads. */
export const LAYOUT_MEDIA: Record<LayoutClass, string> = {
  wide: "(orientation: landscape) and (height >= 35rem), (orientation: landscape) and (width >= 70rem)",
  tablet: "(orientation: portrait) and (width >= 37.5rem)",
  phone: "(orientation: portrait) and (width < 37.5rem) and (height >= 37.5rem)",
  "short-phone": "(orientation: portrait) and (width < 37.5rem) and (height < 37.5rem)",
  "phone-landscape": "(orientation: landscape) and (height < 35rem) and (width < 70rem)",
};

const CLASSES = Object.keys(LAYOUT_MEDIA) as LayoutClass[];

function current(): LayoutClass {
  return CLASSES.find((name) => window.matchMedia(LAYOUT_MEDIA[name]).matches) ?? "phone";
}

function subscribe(notify: () => void) {
  const queries = CLASSES.map((name) => window.matchMedia(LAYOUT_MEDIA[name]));
  for (const query of queries) query.addEventListener("change", notify);
  return () => {
    for (const query of queries) query.removeEventListener("change", notify);
  };
}

/** The layout class from the viewport alone; the full-screen board with its button is added by `Playing` */
export function useLayoutClass(): LayoutClass {
  return useSyncExternalStore(subscribe, current, () => "phone");
}

/** A phone, held either way. It is asked of the layout class, not of the arrangement, so the answer is the same before and after entering the full-screen board: full screen turns a phone from
    `phone` to `phone-landscape` (both phones), and a tablet or a computer to `wide`. */
export function isPhone(layout: LayoutClass): boolean {
  return layout === "phone" || layout === "short-phone" || layout === "phone-landscape";
}

/** The Stage over everything else in one column: what is under it can be covered (the chat, a sheet) without covering the Stage */
export function isPortrait(arrangement: Arrangement): boolean {
  return arrangement === "tablet" || arrangement === "phone" || arrangement === "short-phone";
}
