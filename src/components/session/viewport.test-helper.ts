import { act } from "@testing-library/react";
import { vi } from "vitest";

/* A viewport for the session screen's tests: `matchMedia` answered by evaluating the condition at a size in pixels, so the tests name sizes and not queries, and the CSS variants can be evaluated by
   the same code. jsdom has no layout, so nothing else follows the size. */

export type Viewport = { width: number; height: number };

const REM = 16;

/** One size of each layout class, as in the design */
export const VIEWPORTS = {
  wide: { width: 1440, height: 789 },
  tablet: { width: 820, height: 1070 },
  phone: { width: 393, height: 659 },
  "short-phone": { width: 375, height: 553 },
  "phone-landscape": { width: 852, height: 342 },
} as const satisfies Record<string, Viewport>;

/** Enough of the media syntax: a comma-separated list (or), `and`, the ranges of `width` and `height` in rem, and `orientation`. A preference (`prefers-…`) is not set. */
export function evaluateMedia(condition: string, { width, height }: Viewport): boolean {
  return condition.split(",").some((list) =>
    list.split(/\band\b/).every((part) => {
      const feature = part.trim().replace(/^\(|\)$/g, "").trim();
      if (feature.startsWith("prefers-")) return false;
      const orientation = feature.match(/^orientation\s*:\s*(landscape|portrait)$/);
      /* The browser's rule: portrait when the height is at least the width */
      if (orientation) return (height >= width ? "portrait" : "landscape") === orientation[1];
      const range = feature.match(/^(width|height)\s*(>=|<=|>|<)\s*([\d.]+)rem$/);
      if (!range) throw new Error(`Unsupported media feature: ${feature}`);
      const value = range[1] === "width" ? width : height;
      const bound = Number(range[3]) * REM;
      return { ">=": value >= bound, "<=": value <= bound, ">": value > bound, "<": value < bound }[range[2] as ">=" | "<=" | ">" | "<"];
    }),
  );
}

/** Answers `matchMedia` for a size, and for the next one (`resize`), telling every subscriber as the browser does. Undone by `vi.unstubAllGlobals`. */
export function stubViewport(initial: Viewport) {
  let size = initial;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (text: string) => ({
    get matches() { return evaluateMedia(text, size); },
    media: text,
    addEventListener: (_type: string, listener: () => void) => { listeners.add(listener); },
    removeEventListener: (_type: string, listener: () => void) => { listeners.delete(listener); },
  }));
  return {
    listeners,
    resize: (next: Viewport) => {
      size = next;
      act(() => { for (const listener of [...listeners]) listener(); });
    },
  };
}
