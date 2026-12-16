// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LAYOUT_MEDIA, isPhone, isPortrait, useLayoutClass, type LayoutClass } from "./use-session-layout";
import { VIEWPORTS, evaluateMedia, stubViewport, type Viewport } from "./viewport.test-helper";

/* The layout class of the lesson screen, from the viewport's shape and height alone, and its five conditions are the CSS variants of the same names. */

const CLASSES = Object.keys(LAYOUT_MEDIA) as LayoutClass[];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const at = (width: number, height: number) => {
  stubViewport({ width, height });
  return renderHook(() => useLayoutClass()).result.current;
};

describe("useLayoutClass", () => {
  it.each([
    /* The design's sizes */
    [1440, 789, "wide"],
    [1366, 633, "wide"],
    [820, 1070, "tablet"],
    [393, 659, "phone"],
    [412, 785, "phone"],
    [375, 553, "short-phone"],
    [852, 342, "phone-landscape"],
    /* Around 560px of height in landscape, narrower than 1120px */
    [1119, 560, "wide"],
    [1119, 559, "phone-landscape"],
    [561, 560, "wide"],
    /* Around 1120px of width in a short landscape window: a laptop at 150% scaling stays wide, at any height */
    [1120, 559, "wide"],
    [1280, 550, "wide"],
    [1280, 500, "wide"],
    [1440, 300, "wide"],
    /* The widest phones on their side */
    [956, 440, "phone-landscape"],
    [1000, 400, "phone-landscape"],
    /* Around 600px of width in portrait: a square is portrait */
    [600, 1000, "tablet"],
    [599, 1000, "phone"],
    [600, 600, "tablet"],
    /* Around 600px of height in portrait */
    [390, 600, "phone"],
    [390, 599, "short-phone"],
    /* A tablet on its side, and a large desktop window */
    [1180, 820, "wide"],
    [2560, 1300, "wide"],
  ] as const)("at %d×%d is %s", (width, height, expected) => {
    expect(at(width, height)).toBe(expected);
  });

  it("follows the viewport from one class to the next and back", () => {
    const viewport = stubViewport(VIEWPORTS.phone);
    const { result } = renderHook(() => useLayoutClass());
    for (const name of [...CLASSES, "phone"] as const) {
      viewport.resize(VIEWPORTS[name]);
      expect(result.current).toBe(name);
    }
  });

  it("stops listening when the screen unmounts", () => {
    const viewport = stubViewport(VIEWPORTS.phone);
    const { unmount } = renderHook(() => useLayoutClass());
    expect(viewport.listeners.size).toBeGreaterThan(0);
    unmount();
    expect(viewport.listeners.size).toBe(0);
  });

  it("is a phone on the server, wherever the screen would put it, since the design starts from it", () => {
    stubViewport(VIEWPORTS.wide);
    function Probe() {
      return <p>{useLayoutClass()}</p>;
    }
    expect(renderToString(<Probe />)).toContain("phone");
  });

  it("calls a phone a phone in both of its orientations, and a tablet or a computer never", () => {
    expect(CLASSES.filter(isPhone)).toEqual(["phone", "short-phone", "phone-landscape"]);
    expect(CLASSES.filter(isPortrait)).toEqual(["tablet", "phone", "short-phone"]);
    expect(isPortrait("board")).toBe(false);
  });
});

/* ———— Matching the CSS ————
   The screen is drawn on the server before «افتح الحصة» (Open the lesson) with the CSS variants, and afterwards `useLayoutClass` decides in JS; if a limit differed between the two, the classes of one
   layout would be drawn in the tree of another. The file is read as text and the conditions are compared by evaluating them at sizes around every limit. */

const css = readFileSync(join(process.cwd(), "src/styles/globals.css"), "utf8");

/** The media condition inside `@custom-variant <name> { @media <condition> { … */
function variantCondition(name: string): string {
  const match = css.match(new RegExp(`@custom-variant\\s+${name}\\s*\\{\\s*@media\\s+([^{]+)\\{`));
  if (!match) throw new Error(`No @custom-variant ${name} with an @media condition in globals.css`);
  return match[1]!.trim();
}

describe("the layout classes agree with the CSS variants", () => {
  /* Fractions too: a zoomed browser has them, and a `max-width` a pixel under the limit would leave a gap there */
  const widths = [320, 375, 559.5, 560, 599.5, 599.9, 600, 600.5, 820, 1024, 1119.5, 1119.9, 1120, 1120.5, 1280, 1440];
  const heights = [300, 342, 500, 550, 559.5, 559.9, 560, 560.5, 599.5, 600, 600.5, 789, 1300];
  const viewports: Viewport[] = widths.flatMap((width) => heights.map((height) => ({ width, height })));

  it("puts every viewport in exactly one class", () => {
    for (const viewport of viewports) {
      expect(CLASSES.filter((name) => evaluateMedia(LAYOUT_MEDIA[name], viewport)), JSON.stringify(viewport)).toHaveLength(1);
    }
  });

  it.each(CLASSES)("draws `%s:` exactly where the class is chosen", (name) => {
    const condition = variantCondition(name);
    expect(condition.replace(/\s+/g, " ")).toBe(LAYOUT_MEDIA[name]);
    for (const viewport of viewports) expect(evaluateMedia(condition, viewport), JSON.stringify(viewport)).toBe(evaluateMedia(LAYOUT_MEDIA[name], viewport));
  });

  it("draws `upright:` exactly where the Stage is over everything else in one column", () => {
    const condition = variantCondition("upright");
    for (const viewport of viewports) {
      const chosen = CLASSES.find((name) => evaluateMedia(LAYOUT_MEDIA[name], viewport))!;
      expect(evaluateMedia(condition, viewport), JSON.stringify(viewport)).toBe(isPortrait(chosen));
    }
  });
});
