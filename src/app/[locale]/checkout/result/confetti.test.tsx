// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONFETTI_MS, Confetti, PIECES, motionOf } from "./confetti";

const reduced = vi.hoisted(() => ({ value: false }));
vi.mock("motion/react", async (importOriginal) => ({ ...(await importOriginal<typeof import("motion/react")>()), useReducedMotion: () => reduced.value }));
afterEach(() => { cleanup(); reduced.value = false; vi.useRealTimers(); });

describe("the confetti's motion", () => {
  it("gives every animated value one `times` entry per keyframe, so the pieces fade out at the end", () => {
    for (const piece of PIECES) {
      const { animate, transition } = motionOf(piece);
      for (const key of ["x", "y", "rotate", "scale", "opacity"] as const) {
        expect(transition[key].times, key).toHaveLength(animate[key].length);
      }
      expect(animate.opacity.at(-1)).toBe(0);
      expect(transition.opacity.times.at(-1)).toBe(1);
    }
  });

  it("is over in about two seconds", () => {
    expect(CONFETTI_MS).toBeLessThanOrEqual(2500);
  });
});

describe("the confetti", () => {
  it("is decoration that takes no click, and is removed from the page when the burst is over", () => {
    vi.useFakeTimers();
    render(<Confetti />);
    const burst = screen.getByTestId("confetti");
    expect(burst.getAttribute("aria-hidden")).toBe("true");
    expect(burst.className).toContain("pointer-events-none");
    vi.advanceTimersByTime(CONFETTI_MS + 400);
    return vi.waitFor(() => expect(screen.queryByTestId("confetti")).toBeNull());
  });

  it("is not there at all under prefers-reduced-motion", () => {
    reduced.value = true;
    render(<Confetti />);
    expect(screen.queryByTestId("confetti")).toBeNull();
  });
});
