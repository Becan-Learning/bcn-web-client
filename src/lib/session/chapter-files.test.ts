// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentNotFoundError } from "./content";
import { CHAPTER_FRESH_MS, createChapterFiles, needsPageReload } from "./chapter-files";
import { StepTimeoutError, TIMEOUTS_MS } from "./timeouts";

const origins = { json: "/cdn", media: "https://cdn.example.com" };
const FONTS = "/stage-fonts/";

/** مصدر يتحكّم فيه الاختبار: كل وعد يُحَلّ أو يُرفض يدويًا */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function rig() {
  const stage = { loadStageFonts: vi.fn<(url: string) => Promise<void>>(async () => {}), STAGE_W: 1000, STAGE_H: 750 };
  const player = { loadChapter: vi.fn(async (): Promise<unknown> => ({ format: 3, chapter_id: "ch_3", lessons: [] })) };
  const importStage = vi.fn(async () => stage);
  const importPlayer = vi.fn(async () => player);
  const clock = { now: 1_000 };
  const files = createChapterFiles({
    importStage: importStage as never,
    importPlayer: importPlayer as never,
    fontsUrl: FONTS,
    fetchImpl: vi.fn() as never,
    now: () => clock.now,
  });
  return { stage, player, importStage, importPlayer, clock, files };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("warming", () => {
  it("starts the chapter, the engine and then the fonts, and the click shares all of it instead of downloading again", async () => {
    const r = rig();
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.player.loadChapter).toHaveBeenCalledOnce();
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(r.stage.loadStageFonts).toHaveBeenCalledExactlyOnceWith(FONTS);

    const loaded = await r.files.load(origins, "calc", 3);
    expect(r.player.loadChapter).toHaveBeenCalledOnce();
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(loaded.stage).toBe(r.stage);
    expect(loaded.player).toBe(r.player);
  });

  it("joins a warm that is still in flight: the click waits for it and starts nothing new", async () => {
    const r = rig();
    const engine = deferred<typeof r.stage>();
    r.importStage.mockReturnValue(engine.promise);
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(0);

    let done = false;
    const loading = r.files.load(origins, "calc", 3).then((loaded) => { done = true; return loaded; });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    expect(r.importStage).toHaveBeenCalledOnce();

    engine.resolve(r.stage);
    await loading;
    expect(done).toBe(true);
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(r.stage.loadStageFonts).toHaveBeenCalledTimes(2);
    expect(r.stage.loadStageFonts.mock.calls.every(([url]) => url === FONTS)).toBe(true);
  });

  it("is the same as never having warmed when the click comes first", async () => {
    const r = rig();
    const loaded = await r.files.load(origins, "calc", 3);
    expect(loaded.stage).toBe(r.stage);
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(r.player.loadChapter).toHaveBeenCalledOnce();
  });

  it("never rejects, even when everything it starts fails", async () => {
    const r = rig();
    r.importStage.mockRejectedValue(new Error("offline"));
    r.player.loadChapter.mockRejectedValue(new Error("offline"));
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(10);
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it("does not let a failed warm poison the click: the click loads again and succeeds", async () => {
    const r = rig();
    r.importStage.mockRejectedValueOnce(new Error("offline"));
    r.player.loadChapter.mockRejectedValueOnce(new Error("offline"));
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(0);

    const loaded = await r.files.load(origins, "calc", 3);
    expect(loaded.stage).toBe(r.stage);
    expect(r.importStage).toHaveBeenCalledTimes(2);
    expect(r.player.loadChapter).toHaveBeenCalledTimes(2);
  });

  it("retries once inside the click when the warm it was waiting for fails, but shows the click's own failure", async () => {
    const r = rig();
    const first = deferred<typeof r.stage>();
    r.importStage.mockReturnValueOnce(first.promise).mockRejectedValueOnce(new Error("still offline"));
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(0);
    const loading = r.files.load(origins, "calc", 3);
    const caught = loading.catch((error: unknown) => error);
    first.reject(new Error("offline"));
    expect(await caught).toMatchObject({ message: "still offline" });
    expect(r.importStage).toHaveBeenCalledTimes(2);
  });

  it("retries a font load that failed in the warm", async () => {
    const r = rig();
    r.stage.loadStageFonts.mockRejectedValueOnce(new Error("font"));
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(0);
    await r.files.load(origins, "calc", 3);
    expect(r.stage.loadStageFonts).toHaveBeenCalledTimes(2);
    expect(r.importStage).toHaveBeenCalledOnce();
  });
});

describe("chapter.json freshness", () => {
  it("reuses a warm result for a minute and asks again after that", async () => {
    const r = rig();
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(0);
    r.clock.now += CHAPTER_FRESH_MS - 1;
    await r.files.load(origins, "calc", 3);
    expect(r.player.loadChapter).toHaveBeenCalledOnce();

    r.clock.now += 2;
    await r.files.load(origins, "calc", 3);
    expect(r.player.loadChapter).toHaveBeenCalledTimes(2);
  });

  it("keeps another Chapter's result out", async () => {
    const r = rig();
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(0);
    await r.files.load(origins, "calc", 4);
    expect(r.player.loadChapter).toHaveBeenCalledTimes(2);
  });

  it("tells the click a missing chapter at once, without waiting for the engine", async () => {
    const r = rig();
    r.player.loadChapter.mockRejectedValue(new ContentNotFoundError("chapter.json"));
    r.importStage.mockReturnValue(new Promise(() => {}));
    await expect(r.files.load(origins, "calc", 3)).rejects.toBeInstanceOf(ContentNotFoundError);
  });
});

describe("the click's timeouts", () => {
  it("fails with a timeout when the engine chunk stalls, and a new click starts a fresh load", async () => {
    const r = rig();
    r.importStage.mockReturnValueOnce(new Promise(() => {}));
    const first = r.files.load(origins, "calc", 3).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.engine);
    const error = await first;
    expect(error).toBeInstanceOf(StepTimeoutError);
    expect(error).toMatchObject({ step: "engine" });
    expect(needsPageReload(error)).toBe(true);

    const loaded = await r.files.load(origins, "calc", 3);
    expect(loaded.stage).toBe(r.stage);
    expect(r.importStage).toHaveBeenCalledTimes(2);
  });

  it("gives the click its own time even when the warm began long before", async () => {
    const r = rig();
    const engine = deferred<typeof r.stage>();
    r.importStage.mockReturnValue(engine.promise);
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.engine * 2);
    const loading = r.files.load(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.engine - 1);
    engine.resolve(r.stage);
    await expect(loading).resolves.toMatchObject({ stage: r.stage });
  });

  it("fails with a timeout when the fonts stall", async () => {
    const r = rig();
    r.stage.loadStageFonts.mockReturnValueOnce(new Promise(() => {}));
    const loading = r.files.load(origins, "calc", 3).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.fonts);
    expect(await loading).toMatchObject({ name: "StepTimeoutError", step: "fonts" });
  });

  it("does not time out a fast load", async () => {
    const r = rig();
    await r.files.load(origins, "calc", 3);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("needsPageReload", () => {
  it("is true for a chunk the runtime gave up on or a stalled engine, and false for what a retry heals", () => {
    expect(needsPageReload(Object.assign(new Error("Failed to load chunk"), { name: "ChunkLoadError" }))).toBe(true);
    expect(needsPageReload(new StepTimeoutError("engine", 1))).toBe(true);
    expect(needsPageReload(new StepTimeoutError("fonts", 1))).toBe(true);
    expect(needsPageReload(new StepTimeoutError("json", 1))).toBe(false);
    expect(needsPageReload(new TypeError("network"))).toBe(false);
    expect(needsPageReload(new ContentNotFoundError("x"))).toBe(false);
  });
});
