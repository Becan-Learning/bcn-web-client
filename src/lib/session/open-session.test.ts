import { afterEach, describe, expect, it, vi } from "vitest";
import { openSession } from "./open-session";
import { TIMEOUTS_MS } from "./timeouts";

const input = { courseId: "demo-ifrs", chapterNumber: 18, language: "Arabic" } as const;
const opened = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  liveAnswers: { cap: 10, used: 0, countShown: true, warnAt: 3 },
  resume: { lesson: "five-step-model", topic: "five-steps", finished: false },
  pace: "standard",
  paces: ["standard", "revision"],
};
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
const error = (status: number, code: string) => reply(status, { error: { message: "x", code } });

describe("openSession", () => {
  it("posts the Chapter and language to /api/v1/sessions and returns the Resume point and Pace", async () => {
    const fetchImpl = reply(200, opened);
    const outcome = await openSession(input, fetchImpl);
    expect(outcome).toEqual({ kind: "opened", session: opened });
    expect(fetchImpl).toHaveBeenCalledWith("/api/v1/sessions", expect.objectContaining({
      method: "POST",
      body: JSON.stringify(input),
    }));
  });

  it("returns the Session's Paces as the backend lists them, the Pace being one of them", async () => {
    const outcome = await openSession(input, reply(200, { ...opened, pace: "revision", paces: ["detailed", "standard", "revision"] }));
    expect(outcome).toMatchObject({ kind: "opened", session: { pace: "revision", paces: ["detailed", "standard", "revision"] } });
  });

  it("accepts a Session of one Pace", async () => {
    expect(await openSession(input, reply(200, { ...opened, paces: ["standard"] }))).toMatchObject({ kind: "opened", session: { paces: ["standard"] } });
  });

  it("maps 409 LANGUAGE_NOT_AVAILABLE (the page's Availability was stale) to language-not-available", async () => {
    expect(await openSession(input, error(409, "LANGUAGE_NOT_AVAILABLE"))).toEqual({ kind: "language-not-available" });
  });

  it("accepts no Resume point and an unlimited Live answer cap", async () => {
    const outcome = await openSession(input, reply(200, { ...opened, resume: null, liveAnswers: { cap: null, used: 2, countShown: false, warnAt: 10 } }));
    expect(outcome).toMatchObject({ kind: "opened", session: { resume: null, liveAnswers: { cap: null, used: 2, countShown: false, warnAt: 10 } } });
  });

  it("maps 403 CHAPTER_LOCKED (the Plan does not open the Chapter) to locked", async () => {
    expect(await openSession(input, error(403, "CHAPTER_LOCKED"))).toEqual({ kind: "locked" });
  });

  it("maps 403 CHAPTER_NOT_PUBLISHED to not-allowed", async () => {
    expect(await openSession(input, error(403, "CHAPTER_NOT_PUBLISHED"))).toEqual({ kind: "not-allowed" });
  });

  it("no longer knows the time and Enrollment refusals the backend removed (ADR 0021): they are plain failures", async () => {
    for (const code of ["SESSIONS_USED_UP", "MINUTES_USED_UP", "NOT_ENROLLED"]) expect(await openSession(input, error(403, code))).toEqual({ kind: "failed" });
  });

  it("drops the time fields an older backend still sent", async () => {
    const outcome = await openSession(input, reply(200, { ...opened, grantedSeconds: 1500, secondsLeft: 1200, sessionLimit: "session" }));
    expect(outcome).toEqual({ kind: "opened", session: opened });
  });

  it("maps 401 to signed-out, whatever the body", async () => {
    expect(await openSession(input, error(401, "UNAUTHORIZED"))).toEqual({ kind: "signed-out" });
    expect(await openSession(input, vi.fn(async () => new Response("", { status: 401 })))).toEqual({ kind: "signed-out" });
  });

  it("fails on other errors, on a malformed answer and when the network is down", async () => {
    expect(await openSession(input, error(500, "INTERNAL"))).toEqual({ kind: "failed" });
    expect(await openSession(input, reply(200, { sessionId: "x" }))).toEqual({ kind: "failed" });
    expect(await openSession(input, reply(200, { ...opened, pace: "fast" }))).toEqual({ kind: "failed" });
    expect(await openSession(input, reply(200, { ...opened, paces: undefined }))).toEqual({ kind: "failed" });
    expect(await openSession(input, reply(200, { ...opened, paces: [] }))).toEqual({ kind: "failed" });
    expect(await openSession(input, error(409, "SOMETHING_ELSE"))).toEqual({ kind: "failed" });
    expect(await openSession(input, vi.fn(async () => { throw new TypeError("network"); }))).toEqual({ kind: "failed" });
  });
});

describe("openSession on a connection that stalls", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("gives up after its limit and reports a failure the screen can retry, not a hang", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
    }));
    const outcome = openSession(input, fetchImpl as never);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.openSession - 1);
    let settled = false;
    void outcome.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toEqual({ kind: "failed" });
  });

  it("also covers a reply whose body never finishes", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => new Response(new ReadableStream({
      start(controller) { init?.signal?.addEventListener("abort", () => controller.error(init.signal!.reason)); },
    }), { status: 200 }));
    const outcome = openSession(input, fetchImpl as never);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.openSession);
    expect(await outcome).toEqual({ kind: "failed" });
  });

  it("can be asked again after a timeout (the server continues the open Session, so nothing is opened twice)", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn()
      .mockImplementationOnce((_url: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => { init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)); }))
      .mockImplementationOnce(async () => new Response(JSON.stringify(opened), { status: 200 }));
    const first = openSession(input, fetchImpl as never);
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.openSession);
    expect(await first).toEqual({ kind: "failed" });
    expect(await openSession(input, fetchImpl as never)).toMatchObject({ kind: "opened" });
  });
});
