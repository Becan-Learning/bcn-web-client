// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataSaverOn, whenIdle } from "./idle";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("whenIdle", () => {
  it("runs the task when the browser is idle, with a time limit, and cancels it on request", () => {
    const request = vi.fn<(task: () => void, options?: { timeout: number }) => number>(() => 7);
    const cancel = vi.fn();
    vi.stubGlobal("requestIdleCallback", request);
    vi.stubGlobal("cancelIdleCallback", cancel);
    const task = vi.fn();
    const stop = whenIdle(task);
    expect(request).toHaveBeenCalledWith(task, { timeout: 3_000 });
    expect(task).not.toHaveBeenCalled();
    stop();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  describe("without requestIdleCallback (Safari)", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.stubGlobal("requestIdleCallback", undefined);
    });

    it("runs it a moment after, not at once", async () => {
      const task = vi.fn();
      whenIdle(task);
      await vi.advanceTimersByTimeAsync(0);
      expect(task).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_500);
      expect(task).toHaveBeenCalledOnce();
    });

    it("does not run it once cancelled", async () => {
      const task = vi.fn();
      whenIdle(task)();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(task).not.toHaveBeenCalled();
    });
  });
});

describe("dataSaverOn", () => {
  it("is true only when the browser reports Save-Data", () => {
    expect(dataSaverOn()).toBe(false);
    vi.stubGlobal("navigator", { connection: { saveData: false } });
    expect(dataSaverOn()).toBe(false);
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    expect(dataSaverOn()).toBe(true);
  });
});
