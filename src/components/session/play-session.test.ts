// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StepTimeoutError, TIMEOUTS_MS } from "@/lib/session/timeouts";

/* The real audio clock needs a working audio element; here is a clock the test controls, so the timeout that `createPlayback` wraps around it can be seen */
const base = vi.hoisted(() => ({
  position: 0,
  load: vi.fn<(url: string) => Promise<void>>(() => new Promise(() => {})),
  play: vi.fn(async () => {}),
}));
vi.mock("@becan/player", () => ({
  createWebAudioClock: () => ({
    load: base.load,
    play: base.play,
    pause: vi.fn(),
    seek: vi.fn(),
    get positionMs() { return base.position; },
    get durationMs() { return 1234; },
    onPosition: () => () => {},
    onEnded: () => () => {},
  }),
}));

import { createPlayback, releasePlayback } from "./play-session";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Audio", class { src = ""; play = async () => {}; pause() {} removeAttribute() {} load() {} });
  base.load.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the page's audio clock", () => {
  it("rejects a file that is not ready after its limit, so the core reports an error instead of loading forever", async () => {
    const { clock } = createPlayback();
    const loading = clock.load("https://cdn.example.com/a.mp3").catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.audioReady - 1);
    let settled = false;
    void loading.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await loading).toBeInstanceOf(StepTimeoutError);
  });

  it("lets a file that becomes ready in time through", async () => {
    base.load.mockResolvedValueOnce(undefined);
    const { clock } = createPlayback();
    await expect(clock.load("https://cdn.example.com/a.mp3")).resolves.toBeUndefined();
    expect(base.load).toHaveBeenCalledWith("https://cdn.example.com/a.mp3");
  });

  it("passes the position and the length through live, not as a copy", () => {
    const { clock } = createPlayback();
    base.position = 10;
    expect(clock.positionMs).toBe(10);
    base.position = 2500;
    expect(clock.positionMs).toBe(2500);
    expect(clock.durationMs).toBe(1234);
  });

  it("leaves no timer to reject after the student left, since the removed source never settles the load", async () => {
    const playback = createPlayback();
    const outcome = vi.fn();
    void playback.clock.load("https://cdn.example.com/a.mp3").then(outcome, outcome);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.audioReady - 1_000);
    releasePlayback(playback);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.audioReady * 2);
    expect(outcome).not.toHaveBeenCalled();
  });

  it("limits only the newest load: a file the next one replaced is not rejected on its own clock", async () => {
    const { clock } = createPlayback();
    const first = vi.fn();
    const second = vi.fn();
    void clock.load("https://cdn.example.com/a.mp3").then(first, first);
    await vi.advanceTimersByTimeAsync(10_000);
    void clock.load("https://cdn.example.com/b.mp3").then(second, second);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.audioReady - 1);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(second).toHaveBeenCalledOnce();
    expect(second.mock.calls[0][0]).toBeInstanceOf(StepTimeoutError);
    expect(first).not.toHaveBeenCalled();
  });

  it("still lets the replaced file settle with the element: it follows the element's own result, not a timer", async () => {
    const pending: Array<(value?: void) => void> = [];
    base.load.mockImplementation(() => new Promise<void>((resolve) => { pending.push(resolve); }));
    const { clock } = createPlayback();
    const first = clock.load("https://cdn.example.com/a.mp3");
    void clock.load("https://cdn.example.com/b.mp3");
    pending[0]();
    await expect(first).resolves.toBeUndefined();
    base.load.mockImplementation(() => new Promise(() => {}));
  });
});

describe("the stage fonts' address", () => {
  it("carries the vendored bcn-stage version, from the same place the folder's name comes from", async () => {
    const { STAGE_FONTS_URL } = await import("./play-session");
    const installed = JSON.parse((await import("node:fs")).readFileSync("node_modules/@becan/stage/package.json", "utf8")).version;
    expect(STAGE_FONTS_URL).toBe(`/stage-fonts/${installed}/`);
    expect(STAGE_FONTS_URL).not.toContain("undefined");
  });
});
