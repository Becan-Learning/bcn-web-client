// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_JSON_LOAD_TIMEOUT_MS } from "@becan/player";
import { ContentNotFoundError } from "./content";
import { CHAPTER_FRESH_MS, createChapterFiles, isPoisonedChunk, needsPageReload } from "./chapter-files";
import { StepTimeoutError, TIMEOUTS_MS } from "./timeouts";

const origins = { json: "/cdn", media: "https://cdn.example.com" };
const FONTS = "/stage-fonts/";

/** A source the test controls: each promise is resolved or rejected by hand */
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
  it("fails with a timeout when the engine chunk stalls, and a new click rejoins that same download instead of discarding it", async () => {
    const r = rig();
    const engine = deferred<typeof r.stage>();
    r.importStage.mockReturnValueOnce(engine.promise);
    const first = r.files.load(origins, "calc", 3).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.engine);
    const error = await first;
    expect(error).toBeInstanceOf(StepTimeoutError);
    expect(error).toMatchObject({ step: "engine", repeated: false });
    expect(needsPageReload(error)).toBe(false);

    const second = r.files.load(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.engine - 1_000);
    engine.resolve(r.stage);
    await expect(second).resolves.toMatchObject({ stage: r.stage });
    expect(r.importStage).toHaveBeenCalledOnce();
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
    expect(await loading).toMatchObject({ name: "StepTimeoutError", step: "fonts", repeated: false });
  });

  it("does not time out a fast load", async () => {
    const r = rig();
    await r.files.load(origins, "calc", 3);
    expect(vi.getTimerCount()).toBe(0);
  });
});

const chunkError = () => Object.assign(new Error("Failed to load chunk"), { name: "ChunkLoadError" });

describe("a chunk the runtime gave up on", () => {
  it("fails the click at once, with that same error and no second import, when the warm was the one that failed", async () => {
    const r = rig();
    r.importStage.mockRejectedValue(chunkError());
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.importStage).toHaveBeenCalledOnce();

    const error = await r.files.load(origins, "calc", 3).catch((e: unknown) => e);
    expect(isPoisonedChunk(error)).toBe(true);
    expect(needsPageReload(error)).toBe(true);
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(r.stage.loadStageFonts).not.toHaveBeenCalled();
  });

  it("stays failed for the page's life, as the runtime keeps it, so a later click does not import again either", async () => {
    const r = rig();
    r.importStage.mockRejectedValue(chunkError());
    await r.files.load(origins, "calc", 3).catch(() => undefined);
    await r.files.load(origins, "calc", 3).catch(() => undefined);
    expect(r.importStage).toHaveBeenCalledOnce();
  });

  it("is the click's own failure when no warm ran, and the same error", async () => {
    const r = rig();
    r.importStage.mockRejectedValue(chunkError());
    const error = await r.files.load(origins, "calc", 3).catch((e: unknown) => e);
    expect(isPoisonedChunk(error)).toBe(true);
  });

  it("is not told apart from other failures by a warm that failed some other way: that one still gets the click's own try", async () => {
    const r = rig();
    r.importStage.mockRejectedValueOnce(new Error("offline"));
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(0);
    await expect(r.files.load(origins, "calc", 3)).resolves.toMatchObject({ stage: r.stage });
    expect(r.importStage).toHaveBeenCalledTimes(2);
  });
});

describe("a download that is slow but still arriving", () => {
  it("is rejoined by the retry after one stall of the engine, and only a second stall in a row asks for a reload", async () => {
    const r = rig();
    r.importStage.mockReturnValue(new Promise(() => {}));
    const outcomes: unknown[] = [];
    for (let i = 0; i < 2; i++) {
      const loading = r.files.load(origins, "calc", 3).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.engine);
      outcomes.push(await loading);
    }
    expect(outcomes[0]).toMatchObject({ step: "engine", repeated: false });
    expect(needsPageReload(outcomes[0])).toBe(false);
    expect(outcomes[1]).toMatchObject({ step: "engine", repeated: true });
    expect(needsPageReload(outcomes[1])).toBe(true);
    expect(r.importStage).toHaveBeenCalledOnce();
  });

  it("rejoins the fonts' shared load on the retry (the package keeps it), and a second stall in a row asks for a reload", async () => {
    const r = rig();
    r.stage.loadStageFonts.mockReturnValue(new Promise(() => {}));
    const outcomes: unknown[] = [];
    for (let i = 0; i < 2; i++) {
      const loading = r.files.load(origins, "calc", 3).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.fonts);
      outcomes.push(await loading);
    }
    expect(outcomes[0]).toMatchObject({ step: "fonts", repeated: false });
    expect(needsPageReload(outcomes[0])).toBe(false);
    expect(outcomes[1]).toMatchObject({ step: "fonts", repeated: true });
    expect(needsPageReload(outcomes[1])).toBe(true);
    expect(r.stage.loadStageFonts).toHaveBeenCalledTimes(2);
    expect(r.importStage).toHaveBeenCalledOnce();
  });

  it("counts only stalls in a row: a font load that finishes, or fails otherwise, between them starts the count again", async () => {
    const r = rig();
    const stall = async () => {
      r.stage.loadStageFonts.mockReturnValueOnce(new Promise(() => {}));
      const loading = r.files.load(origins, "calc", 3).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.fonts);
      return loading;
    };
    expect(await stall()).toMatchObject({ repeated: false });
    await r.files.load(origins, "calc", 3);
    expect(await stall()).toMatchObject({ repeated: false });
    r.stage.loadStageFonts.mockRejectedValueOnce(new Error("font"));
    await r.files.load(origins, "calc", 3).catch(() => undefined);
    expect(await stall()).toMatchObject({ repeated: false });
  });

  it("does not mix the two resources: one stall of each is no repeat", async () => {
    const r = rig();
    const engine = deferred<typeof r.stage>();
    r.importStage.mockReturnValueOnce(engine.promise);
    const first = r.files.load(origins, "calc", 3).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.engine);
    expect(await first).toMatchObject({ step: "engine", repeated: false });
    engine.resolve(r.stage);
    r.stage.loadStageFonts.mockReturnValueOnce(new Promise(() => {}));
    const second = r.files.load(origins, "calc", 3).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.fonts);
    expect(await second).toMatchObject({ step: "fonts", repeated: false });
  });
});

describe("needsPageReload", () => {
  it("is true for a chunk the runtime gave up on or a stall that came twice in a row, and false for what a retry heals", () => {
    expect(needsPageReload(chunkError())).toBe(true);
    expect(needsPageReload(new StepTimeoutError("engine", 1, true))).toBe(true);
    expect(needsPageReload(new StepTimeoutError("fonts", 1, true))).toBe(true);
    expect(needsPageReload(new StepTimeoutError("engine", 1))).toBe(false);
    expect(needsPageReload(new StepTimeoutError("fonts", 1))).toBe(false);
    expect(needsPageReload(new StepTimeoutError("openSession", 1))).toBe(false);
    expect(needsPageReload(new TypeError("network"))).toBe(false);
    expect(needsPageReload(new ContentNotFoundError("x"))).toBe(false);
  });

  it("calls only the chunk the runtime gave up on poisoned: a stall alone may still arrive", () => {
    expect(isPoisonedChunk(chunkError())).toBe(true);
    expect(isPoisonedChunk(new StepTimeoutError("engine", 1, true))).toBe(false);
    expect(isPoisonedChunk("ChunkLoadError")).toBe(false);
  });
});

/* The real `loadChapter`, the app loader and a fetch that honours the abort signal: the timeout is the player's own JSON deadline, which aborts the fetch, not a mocked load */
describe("a chapter.json that stalls in the warm", () => {
  const chapterJson = { format: 3, course_id: "calc", chapter_id: "ch_3", lessons: [] };
  type Call = { signal: AbortSignal; respond: () => void };
  function realRig() {
    const calls: Call[] = [];
    const fetchImpl = vi.fn((_input: unknown, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      const signal = init!.signal!;
      signal.addEventListener("abort", () => reject(signal.reason));
      calls.push({ signal, respond: () => resolve(new Response(JSON.stringify(chapterJson), { status: 200 })) });
    }));
    const stage = { loadStageFonts: vi.fn(async () => {}), STAGE_W: 1000, STAGE_H: 750 };
    const files = createChapterFiles({
      importStage: (async () => stage) as never,
      importPlayer: () => import("@becan/player"),
      fontsUrl: FONTS,
      fetchImpl: fetchImpl as never,
    });
    return { calls, fetchImpl, files };
  }

  it("gives a click that came late its own full time with a fetch of its own, instead of failing a second after the warm's leftover", async () => {
    const r = realRig();
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(DEFAULT_JSON_LOAD_TIMEOUT_MS - 1_000);
    expect(r.fetchImpl).toHaveBeenCalledOnce();

    const loading = r.files.load(origins, "calc", 3);
    const outcome = vi.fn();
    void loading.then(outcome, outcome);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(r.calls[0].signal.aborted).toBe(true);
    expect(r.fetchImpl).toHaveBeenCalledTimes(2);
    expect(outcome).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(DEFAULT_JSON_LOAD_TIMEOUT_MS - 1_000);
    expect(outcome).not.toHaveBeenCalled();
    r.calls[1].respond();
    await expect(loading).resolves.toMatchObject({ chapter: chapterJson });
  });

  it("shows the click's own failure when that second fetch stalls as well, and not a third try", async () => {
    const r = realRig();
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(DEFAULT_JSON_LOAD_TIMEOUT_MS - 1_000);
    const loading = r.files.load(origins, "calc", 3).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(1_000 + DEFAULT_JSON_LOAD_TIMEOUT_MS);
    const error = await loading;
    expect(error).toMatchObject({ name: "LoadTimeoutError", kind: "json" });
    expect(needsPageReload(error)).toBe(false);
    expect(r.fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("does not try twice for a fetch the click began itself", async () => {
    const r = realRig();
    const loading = r.files.load(origins, "calc", 3).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(DEFAULT_JSON_LOAD_TIMEOUT_MS);
    expect(await loading).toMatchObject({ name: "LoadTimeoutError", kind: "json" });
    expect(r.fetchImpl).toHaveBeenCalledOnce();
  });

  it("is shared when the click comes in time: one fetch for the warm and the click", async () => {
    const r = realRig();
    r.files.warm(origins, "calc", 3);
    await vi.advanceTimersByTimeAsync(2_000);
    const loading = r.files.load(origins, "calc", 3);
    r.calls[0].respond();
    await expect(loading).resolves.toMatchObject({ chapter: chapterJson });
    expect(r.fetchImpl).toHaveBeenCalledOnce();
  });
});
