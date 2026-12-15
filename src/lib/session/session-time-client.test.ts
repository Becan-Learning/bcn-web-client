import { afterEach, describe, expect, it, vi } from "vitest";
import { createSessionTimeClient } from "./session-time-client";
import { TIMEOUTS_MS } from "./timeouts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("session time client", () => {
  it("posts the counted seconds to the Session's heartbeat and returns the reply", async () => {
    const fetchImpl = vi.fn(async () => json({ state: "open" }));
    const client = createSessionTimeClient(fetchImpl);
    const result = await client.heartbeat("s 1", 29);
    /* The reply is the state only; `secondsLeft` is what the vendored player's type still asks for, and any positive number does */
    expect(result).toEqual({ kind: "reply", reply: { state: "open", secondsLeft: expect.any(Number) } });
    expect(result.kind === "reply" && result.reply.secondsLeft).toBeGreaterThan(0);
    expect(fetchImpl).toHaveBeenCalledWith("/api/v1/sessions/s%201/heartbeat", expect.objectContaining({
      method: "POST", body: JSON.stringify({ countedSeconds: 29 }), keepalive: false,
    }));
  });

  it("asks for keepalive when the page is going away, and always for end", async () => {
    const fetchImpl = vi.fn(async () => json({ state: "closed" }));
    const client = createSessionTimeClient(fetchImpl);
    await client.heartbeat("s1", 3, { keepalive: true });
    expect(fetchImpl).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ keepalive: true }));
    expect(await client.end("s1", "student")).toBe(true);
    expect(fetchImpl).toHaveBeenLastCalledWith("/api/v1/sessions/s1/end", expect.objectContaining({
      method: "POST", body: JSON.stringify({ reason: "student" }), keepalive: true,
    }));
  });

  it("tells a 401 and a 404 apart from other failures: they do not heal by retrying", async () => {
    const signedOut = createSessionTimeClient(vi.fn(async () => json({}, 401)));
    expect(await signedOut.heartbeat("s1", 1)).toEqual({ kind: "signed-out" });
    const gone = createSessionTimeClient(vi.fn(async () => json({ error: { code: "SESSION_NOT_FOUND" } }, 404)));
    expect(await gone.heartbeat("s1", 1)).toEqual({ kind: "gone" });
  });

  it("reports failure, never throws, on a network error, an error status or an unknown reply", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = createSessionTimeClient(vi.fn(async () => { throw new TypeError("network"); }));
    expect(await down.heartbeat("s1", 1)).toEqual({ kind: "failed" });
    expect(await down.end("s1", "idle")).toBe(false);

    const refused = createSessionTimeClient(vi.fn(async () => json({ error: { code: "RATE_LIMITED" } }, 429)));
    expect(await refused.heartbeat("s1", 1)).toEqual({ kind: "failed" });
    expect(await refused.end("s1", "student")).toBe(false);

    const odd = createSessionTimeClient(vi.fn(async () => json({ state: "weird" })));
    expect(await odd.heartbeat("s1", 1)).toEqual({ kind: "failed" });
    /* `grant_spent` is gone from the backend (ADR 0021): a reply that still says it is not a state this app knows */
    const spent = createSessionTimeClient(vi.fn(async () => json({ state: "grant_spent" })));
    expect(await spent.heartbeat("s1", 1)).toEqual({ kind: "failed" });
    error.mockRestore();
  });
});

describe("a heartbeat that hangs", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("fails after its limit instead of holding the chain, for the heartbeat and for end", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const hang = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
    }));
    const client = createSessionTimeClient(hang as never);
    const beat = client.heartbeat("s1", 30);
    const end = client.end("s1", "student");
    await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.sessionTime);
    expect(await beat).toEqual({ kind: "failed" });
    expect(await end).toBe(false);
  });
});
