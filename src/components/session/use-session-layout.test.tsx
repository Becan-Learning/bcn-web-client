// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useArrangement } from "./use-session-layout";

/* The screen arrangement (`compact` · `wide` · `board`) from its size alone, and its two queries are the same two CSS variables `wide:` and `compact:`. */

type Query = { text: string; matches: boolean; listeners: Set<() => void> };

/** `matchMedia` records what it was asked and what was subscribed to, and the test controls its answer */
function stubMatchMedia(answer: (query: string) => boolean) {
  const queries = new Map<string, Query>();
  const added: [string, () => void][] = [];
  const removed: [string, () => void][] = [];
  let current = answer;
  vi.stubGlobal("matchMedia", (text: string) => {
    const query = queries.get(text) ?? { text, matches: false, listeners: new Set<() => void>() };
    queries.set(text, query);
    return {
      get matches() { return current(text); },
      media: text,
      addEventListener: (type: string, listener: () => void) => { added.push([type, listener]); query.listeners.add(listener); },
      removeEventListener: (type: string, listener: () => void) => { removed.push([type, listener]); query.listeners.delete(listener); },
    };
  });
  return {
    queries,
    added,
    removed,
    /** The new answer, then every subscriber is notified as the browser does */
    change: (next: (query: string) => boolean) => {
      current = next;
      act(() => { for (const query of queries.values()) for (const listener of [...query.listeners]) listener(); });
    },
  };
}

const WIDE = (query: string) => query.includes("width >= 64rem");
const PHONE = (query: string) => query.includes("height < 30rem");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useArrangement", () => {
  it("is compact when no query matches", () => {
    stubMatchMedia(() => false);
    expect(renderHook(() => useArrangement()).result.current).toBe("compact");
  });

  it("is wide when the wide query matches", () => {
    stubMatchMedia(WIDE);
    expect(renderHook(() => useArrangement()).result.current).toBe("wide");
  });

  it("is board for a phone turned on its side", () => {
    stubMatchMedia(PHONE);
    expect(renderHook(() => useArrangement()).result.current).toBe("board");
  });

  it("is board even if the wide query matches too, since the phone query comes first", () => {
    stubMatchMedia((query) => PHONE(query) || WIDE(query));
    expect(renderHook(() => useArrangement()).result.current).toBe("board");
  });

  it("follows a change event from one arrangement to the next and back", () => {
    const media = stubMatchMedia(() => false);
    const { result } = renderHook(() => useArrangement());
    expect(result.current).toBe("compact");
    media.change(WIDE);
    expect(result.current).toBe("wide");
    media.change(PHONE);
    expect(result.current).toBe("board");
    media.change(() => false);
    expect(result.current).toBe("compact");
  });

  it("listens to both queries, and stops listening to exactly the same ones when the screen unmounts", () => {
    const media = stubMatchMedia(() => false);
    const { unmount } = renderHook(() => useArrangement());
    expect(media.added.map(([type]) => type)).toEqual(["change", "change"]);
    expect(new Set(media.added.map(([, listener]) => listener)).size).toBe(1);
    expect([...media.queries.values()].map((query) => query.listeners.size)).toEqual([1, 1]);
    unmount();
    expect(media.removed).toEqual(media.added);
    expect([...media.queries.values()].every((query) => query.listeners.size === 0)).toBe(true);
  });

  it("does not react to a change after it unmounted", () => {
    const media = stubMatchMedia(() => false);
    const render = vi.fn();
    const { unmount } = renderHook(() => { render(); return useArrangement(); });
    const before = render.mock.calls.length;
    unmount();
    media.change(WIDE);
    expect(render).toHaveBeenCalledTimes(before);
  });

  it("is compact on the server, wherever the screen would put it, since the design starts from compact", () => {
    stubMatchMedia(WIDE);
    function Probe() {
      return <p>{useArrangement()}</p>;
    }
    expect(renderToString(<Probe />)).toContain("compact");
  });
});

/* ———— Matching the CSS ————
   The screen is drawn on the server before «افتح الحصة» (Open the lesson) with the two CSS variables `wide:` and `compact:`, and afterwards `useArrangement` decides in JS; if their two limits differed
   the student would see one shape and then it would switch with a flash. The file is read as text and the two conditions are compared by evaluating them at sizes around the limit. */

const css = readFileSync(join(process.cwd(), "src/styles/globals.css"), "utf8");

/** The media condition inside `@custom-variant <name> { @media <condition> { … */
function variantCondition(name: string): string {
  const match = css.match(new RegExp(`@custom-variant\\s+${name}\\s*\\{\\s*@media\\s+([^{]+)\\{`));
  if (!match) throw new Error(`No @custom-variant ${name} with an @media condition in globals.css`);
  return match[1]!.trim();
}

type Viewport = { widthRem: number; heightRem: number; orientation: "landscape" | "portrait" };

/** Evaluates enough of the media syntax: a comma-separated list (or), `and`, and the `width` features by range and `height` and `orientation` */
function evaluate(condition: string, viewport: Viewport): boolean {
  return condition.split(",").some((list) =>
    list.split(/\band\b/).every((part) => {
      const feature = part.trim().replace(/^\(|\)$/g, "").trim();
      const orientation = feature.match(/^orientation\s*:\s*(landscape|portrait)$/);
      if (orientation) return viewport.orientation === orientation[1];
      const range = feature.match(/^(width|height)\s*(>=|<=|>|<)\s*([\d.]+)rem$/);
      if (!range) throw new Error(`Unsupported media feature: ${feature}`);
      const value = range[1] === "width" ? viewport.widthRem : viewport.heightRem;
      const bound = Number(range[3]);
      return { ">=": value >= bound, "<=": value <= bound, ">": value > bound, "<": value < bound }[range[2] as ">=" | "<=" | ">" | "<"];
    }),
  );
}

describe("the arrangement's breakpoints agree with the CSS variants", () => {
  const widths = [0, 20, 40, 63.9, 63.99, 64, 64.01, 70, 90];
  const heights = [20, 29.9, 30, 50];
  const viewports: Viewport[] = widths.flatMap((widthRem) =>
    heights.flatMap((heightRem) => (["landscape", "portrait"] as const).map((orientation) => ({ widthRem, heightRem, orientation }))),
  );

  /** What the hook actually asks, separated: the wide query (CSS cares about it) and the flipped-phone query (it does not: `board` is an attribute) */
  function hookQueries() {
    const media = stubMatchMedia(() => false);
    renderHook(() => useArrangement()).unmount();
    const texts = [...media.queries.keys()];
    const wide = texts.find(WIDE);
    const phone = texts.find(PHONE);
    if (!wide || !phone) throw new Error(`useArrangement asked for ${JSON.stringify(texts)}`);
    return { wide, phone, count: texts.length };
  }

  it("asks for exactly two queries, the wide one and the phone one", () => {
    expect(hookQueries().count).toBe(2);
  });

  it("states the wide condition the same way in JS and in the `wide:` variant", () => {
    const { wide } = hookQueries();
    const normalize = (text: string) => text.replace(/\s+/g, " ").trim();
    expect(normalize(variantCondition("wide"))).toBe(normalize(wide));
  });

  it("agrees with the `wide:` variant at every size around the breakpoint, in both orientations", () => {
    const { wide } = hookQueries();
    const cssWide = variantCondition("wide");
    for (const viewport of viewports) expect(evaluate(wide, viewport), JSON.stringify(viewport)).toBe(evaluate(cssWide, viewport));
  });

  it("makes the `compact:` variant exactly what is not wide, so every screen is one or the other and never both", () => {
    const { wide } = hookQueries();
    const cssCompact = variantCondition("compact");
    for (const viewport of viewports) {
      expect(evaluate(cssCompact, viewport), JSON.stringify(viewport)).toBe(!evaluate(wide, viewport));
    }
  });

  it("limits the phone query to short landscape screens, so a laptop is never taken for a phone", () => {
    /* A flipped phone is short (under 30rem) and under 70rem; and wide is from 64rem: they intersect between 64 and 70 at a short height, and there the board wins */
    const { phone } = hookQueries();
    const laptop: Viewport = { widthRem: 80, heightRem: 50, orientation: "landscape" };
    expect(evaluate(phone, laptop)).toBe(false);
    expect(evaluate(phone, { widthRem: 40, heightRem: 24, orientation: "landscape" })).toBe(true);
    expect(evaluate(phone, { widthRem: 40, heightRem: 24, orientation: "portrait" })).toBe(false);
  });
});
