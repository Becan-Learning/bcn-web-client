// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StepTimeoutError, TIMEOUTS_MS } from "@/lib/session/timeouts";

/* ساعة الصوت الحقيقية تحتاج عنصر صوت يعمل؛ هنا ساعة يتحكّم فيها الاختبار، لتُرى المهلة التي يلفّها `createPlayback` حولها */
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

import { createPlayback } from "./play-session";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Audio", class { src = ""; play = async () => {}; });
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
});
