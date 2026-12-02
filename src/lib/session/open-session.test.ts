import { describe, expect, it, vi } from "vitest";
import { openSession } from "./open-session";

const input = { courseId: "demo-ifrs", chapterNumber: 18, language: "Arabic" } as const;
const opened = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  grantedSeconds: 1500,
  secondsLeft: 1200,
  sessionLimit: "session",
  liveAnswers: { cap: 10, used: 0 },
  resume: { lesson: "five-step-model", topic: "five-steps", finished: false },
  pace: "standard",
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

  it("accepts no Resume point and an unlimited Live answer cap", async () => {
    const outcome = await openSession(input, reply(200, { ...opened, resume: null, liveAnswers: { cap: null, used: 2 }, sessionLimit: "allowance" }));
    expect(outcome).toMatchObject({ kind: "opened", session: { resume: null, liveAnswers: { cap: null, used: 2 } } });
  });

  it.each(["SESSIONS_USED_UP", "MINUTES_USED_UP"])("maps %s (403) to used-up", async (code) => {
    expect(await openSession(input, error(403, code))).toEqual({ kind: "used-up" });
  });

  it.each(["NOT_ENROLLED", "CHAPTER_NOT_PUBLISHED"])("maps %s to not-allowed", async (code) => {
    expect(await openSession(input, error(403, code))).toEqual({ kind: "not-allowed" });
  });

  it("maps 401 to signed-out, whatever the body", async () => {
    expect(await openSession(input, error(401, "UNAUTHORIZED"))).toEqual({ kind: "signed-out" });
    expect(await openSession(input, vi.fn(async () => new Response("", { status: 401 })))).toEqual({ kind: "signed-out" });
  });

  it("fails on other errors, on a malformed answer and when the network is down", async () => {
    expect(await openSession(input, error(500, "INTERNAL"))).toEqual({ kind: "failed" });
    expect(await openSession(input, reply(200, { sessionId: "x" }))).toEqual({ kind: "failed" });
    expect(await openSession(input, reply(200, { ...opened, pace: "fast" }))).toEqual({ kind: "failed" });
    expect(await openSession(input, vi.fn(async () => { throw new TypeError("network"); }))).toEqual({ kind: "failed" });
  });
});
