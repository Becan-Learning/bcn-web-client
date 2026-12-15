import type { HeartbeatReply, Session, SessionEvent } from "@becan/player";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionTime, HEARTBEAT_MS, MAX_COUNTED_SECONDS } from "./session-time";
import { createSessionTimeClient, type HeartbeatResult, type SessionTimeClient } from "./session-time-client";
import { TIMEOUTS_MS } from "./timeouts";

/* The core is faked: seconds are counted by hand, and it (not the app) decides what happens to the server's reply. */
function fakeCore(counted = 0) {
  const state = { counted, ended: null as string | null };
  const core = {
    takeCountedSeconds: vi.fn(() => { const n = state.counted; state.counted = 0; return n; }),
    reportHeartbeat: vi.fn((reply: HeartbeatReply) => {
      if (reply.state === "superseded" || reply.state === "closed") state.ended = reply.state;
    }),
    snapshot: vi.fn(() => ({ ended: state.ended })),
  };
  return { state, core: core as unknown as Pick<Session, "takeCountedSeconds" | "reportHeartbeat" | "snapshot"> & typeof core };
}

/** Like the real core's `finish()`: `ended` is set (halt) before the `end` event is emitted. */
function coreEnds(time: { handleEvent: (e: SessionEvent) => void }, state: { ended: string | null }, reason: "idle", resume: Extract<SessionEvent, { type: "end" }>["resume"] = null) {
  state.ended = reason;
  time.handleEvent({ type: "end", reason, resume });
}

function fakeClient(reply: () => HeartbeatResult = () => ({ kind: "reply", reply: { state: "open", secondsLeft: 900 } })) {
  const calls: string[] = [];
  const client = {
    heartbeat: vi.fn(async (_id: string, seconds: number, options?: { keepalive?: boolean }) => {
      calls.push(`heartbeat ${seconds}${options?.keepalive ? " keepalive" : ""}`);
      return reply();
    }),
    end: vi.fn(async (_id: string, reason: string) => { calls.push(`end ${reason}`); return true; }),
  };
  return { client: client as SessionTimeClient & typeof client, calls };
}

const tick = (ms = HEARTBEAT_MS) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("the heartbeat", () => {
  it("sends only the counted seconds every 30 s, to the Session's own endpoint, and hands every reply to the core", async () => {
    const { client } = fakeClient();
    const { core, state } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();

    await tick(HEARTBEAT_MS - 1);
    expect(client.heartbeat).not.toHaveBeenCalled();
    state.counted = 28;
    await tick(1);
    expect(client.heartbeat).toHaveBeenCalledExactlyOnceWith("s1", 28, { keepalive: false });
    expect(core.reportHeartbeat).toHaveBeenCalledExactlyOnceWith({ state: "open", secondsLeft: 900 });

    state.counted = 30;
    await tick();
    expect(client.heartbeat).toHaveBeenLastCalledWith("s1", 30, { keepalive: false });
    expect(core.reportHeartbeat).toHaveBeenCalledTimes(2);
    expect(client.end).not.toHaveBeenCalled();
  });

  it("stops when the screen closes, and the pending leave of that close can be cancelled by a re-mount", async () => {
    const { client } = fakeClient();
    const { core } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();
    await tick();
    expect(client.heartbeat).toHaveBeenCalledTimes(1);

    /* StrictMode: an immediate unmount then remount does not end the session */
    time.release();
    time.start();
    await tick(0);
    expect(client.end).not.toHaveBeenCalled();
    await tick();
    expect(client.heartbeat).toHaveBeenCalledTimes(2);

    time.release();
    await tick(0);
    await tick(10 * HEARTBEAT_MS);
    /* No heartbeat after closing, except the last one before `end` */
    expect(client.end).toHaveBeenCalledExactlyOnceWith("s1", "student");
    expect(client.heartbeat).toHaveBeenCalledTimes(3);
  });

  it("carries the seconds of a failed beat to the next one and keeps playing", async () => {
    let fail = true;
    const { client } = fakeClient(() => (fail ? { kind: "failed" } : { kind: "reply", reply: { state: "open", secondsLeft: 800 } }));
    const { core, state } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();

    state.counted = 30;
    await tick();
    expect(client.heartbeat).toHaveBeenLastCalledWith("s1", 30, expect.anything());
    expect(core.reportHeartbeat).not.toHaveBeenCalled();

    fail = false;
    state.counted = 30;
    await tick();
    expect(client.heartbeat).toHaveBeenLastCalledWith("s1", 60, expect.anything());
    expect(core.reportHeartbeat).toHaveBeenCalledExactlyOnceWith({ state: "open", secondsLeft: 800 });
  });

  it("does not stack beats while one is still in flight", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { client } = fakeClient();
    client.heartbeat.mockImplementation(async () => { await gate; return { kind: "reply", reply: { state: "open", secondsLeft: 1 } } as HeartbeatResult; });
    const { core } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();
    await tick(3 * HEARTBEAT_MS);
    expect(client.heartbeat).toHaveBeenCalledTimes(1);
    release();
    await tick(0);
    await tick();
    expect(client.heartbeat).toHaveBeenCalledTimes(2);
  });

  it("keeps the counted seconds of a core that is replaced, for the next beat", async () => {
    const { client } = fakeClient();
    const first = fakeCore(), second = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    const unbind = time.bind(first.core);
    time.start();
    first.state.counted = 17;
    unbind();
    time.bind(second.core);
    second.state.counted = 5;
    await tick();
    expect(client.heartbeat).toHaveBeenCalledExactlyOnceWith("s1", 22, expect.anything());
    expect(second.core.reportHeartbeat).toHaveBeenCalledOnce();
    expect(first.core.reportHeartbeat).not.toHaveBeenCalled();
  });
});

describe("each state of a reply", () => {
  it("open goes to the core, and the beat goes on until the core ends the Session", async () => {
    const replies: HeartbeatResult[] = [
      { kind: "reply", reply: { state: "open", secondsLeft: 900 } },
      { kind: "reply", reply: { state: "open", secondsLeft: 900 } },
    ];
    const { client } = fakeClient(() => replies.shift()!);
    const { core } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();
    await tick();
    expect(core.reportHeartbeat).toHaveBeenLastCalledWith({ state: "open", secondsLeft: 900 });
    await tick();
    expect(client.heartbeat).toHaveBeenCalledTimes(2);
    expect(client.end).not.toHaveBeenCalled();
  });

  it.each(["superseded", "closed"] as const)("%s stops the core, the beat, and sends no end", async (state) => {
    const { client } = fakeClient(() => ({ kind: "reply", reply: { state, secondsLeft: 0 } }));
    const { core } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();
    await tick();
    expect(core.reportHeartbeat).toHaveBeenCalledExactlyOnceWith({ state, secondsLeft: 0 });
    await tick(5 * HEARTBEAT_MS);
    expect(client.heartbeat).toHaveBeenCalledTimes(1);

    time.leave();
    time.release();
    await tick(0);
    expect(client.end).not.toHaveBeenCalled();
  });
});

describe("replies that do not heal", () => {
  it("a 401 stops the beat, goes to sign-in once, and sends no end", async () => {
    const { client } = fakeClient(() => ({ kind: "signed-out" }));
    const onSignedOut = vi.fn();
    const { core } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client, onSignedOut });
    time.bind(core);
    time.start();
    await tick();
    await tick(5 * HEARTBEAT_MS);
    expect(onSignedOut).toHaveBeenCalledOnce();
    expect(client.heartbeat).toHaveBeenCalledOnce();
    time.leave();
    await tick(0);
    expect(client.end).not.toHaveBeenCalled();
  });

  it("a 404 stops the core as closed, stops the beat and sends no end", async () => {
    const { client } = fakeClient(() => ({ kind: "gone" }));
    const { core } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();
    await tick();
    expect(core.reportHeartbeat).toHaveBeenCalledExactlyOnceWith({ state: "closed", secondsLeft: expect.any(Number) });
    await tick(5 * HEARTBEAT_MS);
    expect(client.heartbeat).toHaveBeenCalledOnce();
    time.leave();
    await tick(0);
    expect(client.end).not.toHaveBeenCalled();
  });

  it("never carries more than the backend accepts", async () => {
    const { client } = fakeClient(() => ({ kind: "failed" }));
    const { core, state } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();
    state.counted = MAX_COUNTED_SECONDS;
    await tick();
    state.counted = MAX_COUNTED_SECONDS;
    await tick();
    expect(client.heartbeat).toHaveBeenLastCalledWith("s1", MAX_COUNTED_SECONDS, expect.anything());
  });
});

describe("ending the Session", () => {
  it.each(["idle"] as const)("the core's %s end sends the last counted seconds, then end with that reason, once", async (reason) => {
    const { client, calls } = fakeClient();
    const { core, state } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();

    state.counted = 12;
    coreEnds(time, state, reason, { lesson: "l", topic: "t", finished: false });
    coreEnds(time, state, reason);
    await tick(0);
    expect(calls).toEqual(["heartbeat 12 keepalive", `end ${reason}`]);
    await tick(5 * HEARTBEAT_MS);
    expect(client.heartbeat).toHaveBeenCalledTimes(1);
    expect(client.end).toHaveBeenCalledTimes(1);
  });

  it("ignores the core's time_up end: it follows a grant_spent reply, which the backend no longer sends (ADR 0021)", async () => {
    const { client, calls } = fakeClient();
    const { core } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();
    time.handleEvent({ type: "end", reason: "time_up", resume: null });
    await tick(0);
    expect(calls).toEqual([]);
  });

  it("an end whose snapshot already says ended is still sent: only a backend stop (superseded, closed) suppresses it", async () => {
    const { client, calls } = fakeClient();
    const { core, state } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    const unbind = time.bind(core);
    time.start();
    state.counted = 6;
    coreEnds(time, state, "idle");
    unbind();
    time.release();
    await tick(0);
    expect(calls).toEqual(["heartbeat 6 keepalive", "end idle"]);
  });

  it("the student leaving sends the last seconds, then end student; a later unmount sends nothing more", async () => {
    const { client, calls } = fakeClient();
    const { core, state } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    const unbind = time.bind(core);
    time.start();
    state.counted = 9;
    time.leave();
    unbind();
    time.release();
    await tick(0);
    expect(calls).toEqual(["heartbeat 9 keepalive", "end student"]);
  });

  it("leaving closes the screen without a button: the unmount alone sends the last heartbeat and end student", async () => {
    const { client, calls } = fakeClient();
    const { core, state } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    const unbind = time.bind(core);
    time.start();
    state.counted = 4;
    unbind();
    time.release();
    await tick(0);
    expect(calls).toEqual(["heartbeat 4 keepalive", "end student"]);
  });

  it("an in-flight beat finishes before the last heartbeat and end, and its seconds are not lost on failure", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { client, calls } = fakeClient();
    client.heartbeat.mockImplementationOnce(async (_id: string, seconds: number) => {
      calls.push(`heartbeat ${seconds} (slow)`);
      await gate;
      return { kind: "failed" } as HeartbeatResult;
    });
    const { core, state } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();
    state.counted = 30;
    await tick();
    state.counted = 2;
    coreEnds(time, state, "idle");
    await tick(0);
    expect(calls).toEqual(["heartbeat 30 (slow)"]);
    release();
    await tick(0);
    expect(calls).toEqual(["heartbeat 30 (slow)", "heartbeat 32 keepalive", "end idle"]);
  });

  it("a hidden page sends one urgent beat with keepalive, and not again within seconds", async () => {
    const { client } = fakeClient();
    const { core, state } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client });
    time.bind(core);
    time.start();
    state.counted = 7;
    time.flush();
    time.flush();
    await tick(0);
    expect(client.heartbeat).toHaveBeenCalledExactlyOnceWith("s1", 7, { keepalive: true });
    time.flush();
    await tick(0);
    expect(client.heartbeat).toHaveBeenCalledTimes(1);
    await tick(6_000);
    time.flush();
    await tick(0);
    expect(client.heartbeat).toHaveBeenCalledTimes(2);
    expect(client.end).not.toHaveBeenCalled();
  });
});

afterEach(() => { vi.clearAllMocks(); });

describe("a heartbeat request that hangs (through the real client)", () => {
  it("times out, carries its seconds to the next beat and does not stop the following ones", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const bodies: number[] = [];
    const fetchImpl = vi.fn((_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)).countedSeconds);
      if (bodies.length === 1) {
        return new Promise<Response>((_, reject) => { init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)); });
      }
      return Promise.resolve(new Response(JSON.stringify({ state: "open" }), { status: 200 }));
    });
    const { core, state } = fakeCore();
    const time = createSessionTime({ sessionId: "s1", client: createSessionTimeClient(fetchImpl as never) });
    time.bind(core);
    time.start();

    state.counted = 30;
    await tick();
    expect(bodies).toEqual([30]);
    await tick(TIMEOUTS_MS.sessionTime);
    expect(core.reportHeartbeat).not.toHaveBeenCalled();

    state.counted = 20;
    await tick(HEARTBEAT_MS - TIMEOUTS_MS.sessionTime);
    expect(bodies).toEqual([30, 50]);
    expect(core.reportHeartbeat).toHaveBeenCalledExactlyOnceWith({ state: "open", secondsLeft: expect.any(Number) });
  });
});
