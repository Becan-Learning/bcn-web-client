// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureStageFonts, resetStageFontsForTests, STAGE_FONTS_URL } from "./stage-fonts";

/* jsdom no FontFace: وجه مزيّف يسجّل ما حُمّل ويفشل عند الطلب */
class FakeFace {
  static failing = false;
  status = "unloaded";
  constructor(readonly family: string, readonly source: string) {}
  async load() {
    if (FakeFace.failing) { this.status = "error"; throw new Error("network"); }
    this.status = "loaded";
    return this;
  }
}

const added = new Set<FakeFace>();
const stage = (loadStageFonts: () => Promise<void>) => ({
  loadStageFonts,
  STAGE_FONT: "Becan Stage Sans",
  FONT_SUBSETS: { arabic: "U+0600-06FF", latin: "U+0000-00FF" },
  FONT_WEIGHTS: [400, 700],
  fontFile: (subset: string, weight: number) => `${subset}-${weight}.woff2`,
}) as unknown as Parameters<typeof ensureStageFonts>[0];

beforeEach(() => {
  resetStageFontsForTests();
  FakeFace.failing = false;
  added.clear();
  vi.stubGlobal("FontFace", FakeFace);
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { add: (f: FakeFace) => added.add(f), delete: (f: FakeFace) => added.delete(f), [Symbol.iterator]: () => added[Symbol.iterator]() },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("ensureStageFonts", () => {
  it("lets the Stage package load the fonts from the app's own folder, once", async () => {
    const load = vi.fn(async () => {});
    await ensureStageFonts(stage(load));
    await ensureStageFonts(stage(load));
    expect(load).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledWith(STAGE_FONTS_URL);
    expect(STAGE_FONTS_URL).toBe("/stage-fonts/");
  });

  it("lets a retry succeed after a failure, although the package keeps its first failed promise", async () => {
    const stuck = Promise.reject(new Error("network"));
    stuck.catch(() => {});
    const load = vi.fn(() => stuck);
    await expect(ensureStageFonts(stage(load))).rejects.toThrow("network");

    /* الثانية لا تسأل الحزمة (وعدها المرفوض محفوظ) بل تسجّل وجوهها بنفسها من ثوابتها المصدَّرة */
    await ensureStageFonts(stage(load));
    expect(load).toHaveBeenCalledOnce();
    const faces = [...added];
    expect(faces).toHaveLength(4);
    expect(faces.every((f) => f.status === "loaded")).toBe(true);
    expect(faces[0].source).toContain("/stage-fonts/arabic-400.woff2");

    /* وبعد النجاح لا تُسجَّل مرة ثانية */
    await ensureStageFonts(stage(load));
    expect(added.size).toBe(4);
  });

  it("drops the failed faces of an earlier try and can fail again without caching the failure", async () => {
    const load = vi.fn(async () => { throw new Error("network"); });
    await expect(ensureStageFonts(stage(load))).rejects.toThrow();
    FakeFace.failing = true;
    await expect(ensureStageFonts(stage(load))).rejects.toThrow();
    expect([...added].every((f) => f.status === "error")).toBe(true);
    FakeFace.failing = false;
    await ensureStageFonts(stage(load));
    expect([...added]).toHaveLength(4);
    expect([...added].every((f) => f.status === "loaded")).toBe(true);
  });
});
