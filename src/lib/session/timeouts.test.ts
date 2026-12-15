import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StepTimeoutError, TIMEOUTS_MS, timeoutSignal, withDeadline } from "./timeouts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("timeoutSignal", () => {
  it("aborts with a StepTimeoutError once the step's time is up, and not before", async () => {
    const signal = timeoutSignal("progressWrite");
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.progressWrite - 1);
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
    expect(signal.reason).toBeInstanceOf(StepTimeoutError);
    expect(signal.reason).toMatchObject({ step: "progressWrite", ms: TIMEOUTS_MS.progressWrite });
  });
});

describe("the allowance read after a refusal", () => {
  it("has its own limit here with the rest, one that fake timers drive (AbortSignal.timeout is not driven by them)", async () => {
    expect(TIMEOUTS_MS.allowanceRead).toBe(5_000);
    const signal = timeoutSignal("allowanceRead");
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.allowanceRead);
    expect(signal.reason).toMatchObject({ name: "StepTimeoutError", step: "allowanceRead" });
  });
});

describe("StepTimeoutError", () => {
  it("marks a repeated stall on the error it rejects with only when told to", async () => {
    expect(new StepTimeoutError("engine", 1).repeated).toBe(false);
    expect(new StepTimeoutError("engine", 1, true).repeated).toBe(true);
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

  it("leaves no timer behind when the work finishes or fails", async () => {
    await withDeadline("fonts", Promise.resolve());
    await withDeadline("fonts", Promise.reject(new Error("no"))).catch(() => undefined);
    expect(vi.getTimerCount()).toBe(0);
  });
});
