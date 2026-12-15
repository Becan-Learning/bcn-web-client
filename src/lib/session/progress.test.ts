import { afterEach, describe, expect, it, vi } from "vitest";
import { createProgressWriter } from "./progress";
import { TIMEOUTS_MS } from "./timeouts";

const ok = () => new Response("{}", { status: 200 });

describe("createProgressWriter", () => {
  it("writes the Resume point to the Chapter's progress and the Pace to /me/pace", async () => {
    const fetchImpl = vi.fn(async () => ok());
    const write = createProgressWriter("demo-ifrs", 18, fetchImpl);
    write({ type: "resume-point", resume: { lesson: "five-step-model", topic: "five-steps", finished: false } });
    write({ type: "pace", pace: "revision" });
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(2));
    expect(fetchImpl).toHaveBeenNthCalledWith(1, "/api/v1/me/progress/demo-ifrs/18", expect.objectContaining({
      method: "PUT",
      body: JSON.stringify({ lesson: "five-step-model", topic: "five-steps", finished: false }),
    }));
    expect(fetchImpl).toHaveBeenNthCalledWith(2, "/api/v1/me/pace", expect.objectContaining({ method: "PUT", body: JSON.stringify({ pace: "revision" }) }));
  });

  it("writes the Resume point an end carries, and nothing for an end with none", async () => {
    const fetchImpl = vi.fn(async () => ok());
    const write = createProgressWriter("demo-ifrs", 18, fetchImpl);
    write({ type: "end", reason: "time_up", resume: { lesson: "l", topic: "t", finished: false } });
    write({ type: "end", reason: "idle", resume: null });
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    expect(fetchImpl).toHaveBeenCalledWith("/api/v1/me/progress/demo-ifrs/18", expect.objectContaining({
      method: "PUT", body: JSON.stringify({ lesson: "l", topic: "t", finished: false }),
    }));
  });

  it("sends writes in order, one at a time, so an old write never lands after a newer one", async () => {
    const order: string[] = [];
    let release!: () => void;
    const first = new Promise<void>((resolve) => { release = resolve; });
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const topic = JSON.parse(String(init?.body)).topic as string;
      order.push(`start ${topic}`);
      if (topic === "a") await first;
      order.push(`end ${topic}`);
      return ok();
    });
    const write = createProgressWriter("demo-ifrs", 18, fetchImpl);
    write({ type: "resume-point", resume: { lesson: "l", topic: "a", finished: false } });
    write({ type: "resume-point", resume: { lesson: "l", topic: "b", finished: true } });
    await vi.waitFor(() => expect(order).toEqual(["start a"]));
    release();
    await vi.waitFor(() => expect(order).toEqual(["start a", "end a", "start b", "end b"]));
  });

  it("keeps going when a write fails: resume state must never stop the explanation", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(new TypeError("network"))
      .mockResolvedValueOnce(new Response("{}", { status: 500 }))
      .mockResolvedValue(ok());
    const write = createProgressWriter("demo-ifrs", 18, fetchImpl);
    write({ type: "pace", pace: "detailed" });
    write({ type: "pace", pace: "standard" });
    write({ type: "pace", pace: "revision" });
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(3));
    consoleError.mockRestore();
  });
});

describe("events that are not progress", () => {
  it("ignores ask events and an end with no Resume point instead of writing a Pace", async () => {
    const fetchImpl = vi.fn(async () => ok());
    const write = createProgressWriter("demo-ifrs", 18, fetchImpl);
    write({ type: "end", reason: "time_up", resume: null });
    write({ type: "ask", message: { type: "cancel", turn: 1 } });
    write({ type: "pace", pace: "standard" });
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    expect(fetchImpl).toHaveBeenCalledWith("/api/v1/me/pace", expect.objectContaining({ body: JSON.stringify({ pace: "standard" }) }));
  });
});

describe("a write that hangs", () => {
  afterEach(() => { vi.useRealTimers(); });
  /** Hangs until its signal is aborted */
  const stalls = (init?: RequestInit) => new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
  });

  it("times out, so it no longer blocks the writes behind it, which still go in the order they were made", async () => {
    vi.useFakeTimers();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const sent: string[] = [];
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      sent.push(body.topic ?? body.pace);
      return body.topic === "a" ? stalls(init) : ok();
    });
    const write = createProgressWriter("demo-ifrs", 18, fetchImpl as never);
    write({ type: "resume-point", resume: { lesson: "l", topic: "a", finished: false } });
    write({ type: "pace", pace: "revision" });
    write({ type: "resume-point", resume: { lesson: "l", topic: "b", finished: true } });

    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.progressWrite - 1);
    expect(sent).toEqual(["a"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toEqual(["a", "revision", "b"]);
    expect(consoleError).toHaveBeenCalledWith("Progress write failed", expect.objectContaining({ path: "/api/v1/me/progress/demo-ifrs/18" }));
    consoleError.mockRestore();
  });

  it("keeps working for writes made long after the hang, and keeps keepalive for the page's exit", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = vi.fn()
      .mockImplementationOnce(async (_url: unknown, init?: RequestInit) => stalls(init))
      .mockImplementation(async () => ok());
    const write = createProgressWriter("demo-ifrs", 18, fetchImpl as never);
    write({ type: "pace", pace: "detailed" });
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.progressWrite);
    write({ type: "pace", pace: "standard" });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl).toHaveBeenLastCalledWith("/api/v1/me/pace", expect.objectContaining({ keepalive: true, body: JSON.stringify({ pace: "standard" }) }));
  });
});
