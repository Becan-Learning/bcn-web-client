// @vitest-environment jsdom
import { createStage } from "@becan/stage";
import { afterEach, describe, expect, it } from "vitest";

/* The stage frame fills its space in any shape, and the drawing inside it uses the engine's `viewBox` and `xMidYMid meet` (the largest box at its ratio, centered).
   Taps and the pointer go through `tapAt` in screen coordinates: here on the real engine with a frame taller than the drawing and wider than it (jsdom has no layout:
   the svg's bound is forced). */

const stubMeasure = (text: string, size: number) => text.length * size * 0.55;
const stubTypeset = (tex: string) => ({ w: tex.length * 600, h: 1000, paths: [], texts: [] });

function stageIn(frame: { left: number; top: number; width: number; height: number }) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  document.body.appendChild(svg);
  svg.getBoundingClientRect = () => ({ ...frame, x: frame.left, y: frame.top, right: frame.left + frame.width, bottom: frame.top + frame.height, toJSON: () => ({}) });
  const stage = createStage(svg, { dir: "ltr", measure: stubMeasure, typeset: stubTypeset });
  stage.apply({ op: "add", kind: "callout", id: "co", meaning: "co", props: { box: [100, 100, 300], role: "note", text: "Hello" } } as never);
  stage.settle();
  const [, , w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
  return { stage, w, h };
}

afterEach(() => { document.body.innerHTML = ""; });

describe("tapAt in a frame of any shape", () => {
  it.each([
    ["taller than the drawing", { left: 50, top: 20, width: 600, height: 1400 }],
    ["wider than the drawing", { left: 50, top: 20, width: 2000, height: 700 }],
    ["exactly the drawing's shape", { left: 0, top: 0, width: 1000, height: 1000 * 0.75 }],
  ])("finds a part where the centred drawing puts it (%s)", (_name, frame) => {
    const { stage, w, h } = stageIn(frame);
    const scale = Math.min(frame.width / w, frame.height / h);
    const originX = frame.left + (frame.width - w * scale) / 2;
    const originY = frame.top + (frame.height - h * scale) / 2;
    /* a point inside the callout, in stage units (100..400 across, near the top at 100), mapped to the screen */
    const hit = stage.tapAt(originX + 150 * scale, originY + 110 * scale);
    expect(hit).not.toBeNull();
    /* and the same stage point mapped as if the drawing sat at the frame's top start (the old ratio-box assumption) misses when centred */
    const naive = stage.tapAt(frame.left + 150 * scale, frame.top + 110 * scale);
    if (originX !== frame.left || originY !== frame.top) expect(naive).toBeNull();
  });

  it("returns nothing for a point in the background around the drawing", () => {
    const { stage } = stageIn({ left: 0, top: 0, width: 600, height: 1400 });
    expect(stage.tapAt(5, 5)).toBeNull();
    expect(stage.tapAt(300, 1395)).toBeNull();
  });
});
