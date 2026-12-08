import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StepTimeoutError, TIMEOUTS_MS, timeoutSignal, withDeadline } from "./timeouts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("timeoutSignal", () => {
  it("aborts with a StepTimeoutError once the step's time is up, and not before", async () => {
    const signal = timeoutSignal("json");
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.json - 1);
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
    expect(signal.reason).toBeInstanceOf(StepTimeoutError);
    expect(signal.reason).toMatchObject({ step: "json", ms: TIMEOUTS_MS.json });
  });
});

describe("withDeadline", () => {
  it("passes a result that arrives in time, and a failure, through untouched", async () => {
    await expect(withDeadline("fonts", Promise.resolve(7))).resolves.toBe(7);
    await expect(withDeadline("fonts", Promise.reject(new Error("no")))).rejects.toThrow("no");
  });

  it("stops waiting for work that cannot be cancelled, and swallows its late result", async () => {
    let finish!: (value: number) => void;
    const work = new Promise<number>((resolve) => { finish = resolve; });
    const waited = withDeadline("engine", work);
    const caught = waited.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.engine);
    expect(await caught).toMatchObject({ name: "StepTimeoutError", step: "engine" });
    finish(1);
    await vi.advanceTimersByTimeAsync(0);
  });

  it("leaves no timer behind when the work finishes", async () => {
    await withDeadline("audioReady", Promise.resolve());
    expect(vi.getTimerCount()).toBe(0);
  });
});
