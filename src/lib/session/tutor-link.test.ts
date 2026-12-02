import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DispatchOutcome } from "./tutor-dispatch";
import { createTutorLink, TutorLinkError, type TutorLink } from "./tutor-link";
import type { RoomEvents, TutorRoom } from "./tutor-room";

/** غرفة مزيّفة: الاختبار يتحكّم في وصول الوكيل ومغادرته وانقطاع الاتصال */
function fakeRooms() {
  const rooms: { events: RoomEvents; audio?: HTMLMediaElement; agent: boolean; sent: { topic: string; json: string }[]; silenced: boolean; unlocked: number; closed: boolean; join: { serverUrl: string; token: string; audio?: HTMLMediaElement } }[] = [];
  const connect = vi.fn(async (join: { serverUrl: string; token: string; audio?: HTMLMediaElement }, events: RoomEvents): Promise<TutorRoom> => {
    const state = { events, audio: join.audio, agent: false, sent: [] as { topic: string; json: string }[], silenced: false, unlocked: 0, closed: false, join };
    rooms.push(state);
    return {
      get agentPresent() { return state.agent; },
      publish: async (topic, json) => { state.sent.push({ topic, json }); },
      unlockAudio: () => { state.unlocked += 1; },
      setSilenced: (value) => { state.silenced = value; },
      disconnect: () => { state.closed = true; },
    };
  });
  return { rooms, connect, last: () => rooms[rooms.length - 1]! };
}
const ok: DispatchOutcome = { kind: "ok", token: "t", serverUrl: "wss://lk" };

describe("the tutor link", () => {
  let dispatch: ReturnType<typeof vi.fn<() => Promise<DispatchOutcome>>>;
  let rooms: ReturnType<typeof fakeRooms>;
  let link: TutorLink;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    dispatch = vi.fn(async () => ok);
    rooms = fakeRooms();
    link = createTutorLink({ dispatch, connect: rooms.connect, agentWaitMs: 5_000 });
  });
  afterEach(() => vi.useRealTimers());

  /** يسمح لسلسلة الوعود (النداء، الانضمام) أن تجري */
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it("does nothing until the student shows intent", async () => {
    await settle();
    expect(dispatch).not.toHaveBeenCalled();
    expect(rooms.connect).not.toHaveBeenCalled();
    expect(link.state()).toEqual({ state: "idle" });
  });

  it("calls the dispatcher, joins with its token and is ready once the agent is in the room", async () => {
    const ready = link.ensure();
    await settle();
    expect(link.state()).toEqual({ state: "getting-ready" });
    expect(rooms.connect).toHaveBeenCalledWith({ serverUrl: "wss://lk", token: "t" }, expect.anything());
    expect(rooms.last().unlocked).toBeGreaterThan(0);
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await ready;
    expect(link.state()).toEqual({ state: "ready" });
  });

  it("shares one attempt between concurrent calls, and asks nothing while the agent is still there", async () => {
    const a = link.ensure();
    const b = link.ensure();
    await settle();
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await Promise.all([a, b]);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(rooms.connect).toHaveBeenCalledTimes(1);
    await link.ensure();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("publishes JSON on the topic and delivers the agent's messages to the listeners", async () => {
    const ready = link.ensure();
    await settle();
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await ready;
    await link.publish("ask", { type: "cancel", turn: 2 });
    expect(rooms.last().sent).toEqual([{ topic: "ask", json: JSON.stringify({ type: "cancel", turn: 2 }) }]);
    const tutor = vi.fn();
    const stage = vi.fn();
    link.onTutor(tutor);
    link.onStage(stage);
    rooms.last().events.onTutor({ type: "heard", turn: 1, text: "x" });
    rooms.last().events.onStage({ seq: 0 });
    expect(tutor).toHaveBeenCalledWith({ type: "heard", turn: 1, text: "x" });
    expect(stage).toHaveBeenCalledWith({ seq: 0 });
  });

  it("cannot publish with no room", async () => {
    await expect(link.publish("ask", {})).rejects.toBeInstanceOf(TutorLinkError);
  });

  it("calls the dispatcher again after the agent left when idle, and joins afresh (the follow-up works)", async () => {
    const first = link.ensure();
    await settle();
    const room = rooms.last();
    room.agent = true;
    room.events.onAgentJoined();
    await first;
    room.agent = false;
    room.events.onAgentLeft();
    expect(room.closed).toBe(true);
    expect(link.state()).toEqual({ state: "idle" });
    await expect(link.publish("ask", {})).rejects.toBeInstanceOf(TutorLinkError);

    const again = link.ensure();
    await settle();
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(rooms.rooms).toHaveLength(2);
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await again;
    await link.publish("ask", { type: "open", turn: 3 });
    expect(rooms.last().sent).toHaveLength(1);
    expect(link.state()).toEqual({ state: "ready" });
  });

  it("starts over after the connection drops", async () => {
    const first = link.ensure();
    await settle();
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await first;
    rooms.last().events.onDisconnected();
    expect(link.state()).toEqual({ state: "idle" });
    const again = link.ensure();
    await settle();
    expect(rooms.rooms).toHaveLength(2);
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await again;
  });

  it("ignores what an earlier room says after it was left", async () => {
    const first = link.ensure();
    await settle();
    const old = rooms.last();
    old.agent = true;
    old.events.onAgentJoined();
    await first;
    const tutor = vi.fn();
    link.onTutor(tutor);
    old.events.onAgentLeft();
    old.events.onTutor({ type: "heard", turn: 1, text: "late" });
    expect(tutor).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: "closed" }, "closed"],
    [{ kind: "signed-out" }, "signed-out"],
    [{ kind: "failed" }, "unavailable"],
  ] as const)("fails with %j as %s, and a later call tries again", async (outcome, failure) => {
    dispatch.mockResolvedValueOnce(outcome);
    const attempt = link.ensure();
    const caught = attempt.catch((error: unknown) => error);
    await settle();
    expect(await caught).toMatchObject({ failure });
    expect(link.state()).toEqual({ state: "failed", failure });
    expect(rooms.connect).not.toHaveBeenCalled();

    const retry = link.ensure();
    await settle();
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await retry;
    expect(link.state()).toEqual({ state: "ready" });
  });

  it("gives up when the agent does not arrive, leaving the room so the next call starts clean", async () => {
    const attempt = link.ensure();
    const caught = attempt.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(5_001);
    expect(await caught).toMatchObject({ failure: "timeout" });
    expect(rooms.last().closed).toBe(true);
    expect(link.state()).toEqual({ state: "failed", failure: "timeout" });
  });

  it("fails when the room cannot be joined", async () => {
    rooms.connect.mockRejectedValueOnce(new Error("no route"));
    const caught = link.ensure().catch((error: unknown) => error);
    await settle();
    expect(await caught).toMatchObject({ failure: "unavailable" });
  });

  it("silences the agent's voice now and in the rooms joined later", async () => {
    link.setSilenced(true);
    const ready = link.ensure();
    await settle();
    expect(rooms.last().silenced).toBe(true);
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await ready;
    link.setSilenced(false);
    expect(rooms.last().silenced).toBe(false);
  });

  it("prepares the agent's audio element synchronously inside the call, before any await, once, and hands it to the room", async () => {
    const element = { pause: vi.fn(), removeAttribute: vi.fn(), remove: vi.fn(), srcObject: {} } as unknown as HTMLMediaElement;
    const prepareAudio = vi.fn(() => element);
    const unlocking = createTutorLink({ dispatch, connect: rooms.connect, agentWaitMs: 5_000, prepareAudio });
    const first = unlocking.ensure();
    expect(prepareAudio).toHaveBeenCalledOnce();
    await settle();
    expect(rooms.last().audio).toBe(element);
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await first;
    const unlockedBefore = rooms.last().unlocked;
    void unlocking.ensure();
    expect(rooms.last().unlocked).toBe(unlockedBefore + 1);
    expect(prepareAudio).toHaveBeenCalledOnce();
    unlocking.close();
    expect(element.remove).toHaveBeenCalled();
  });

  it("reports blocked playback from the room and unlocks it on request", async () => {
    const changes = vi.fn();
    link.subscribe(changes);
    const ready = link.ensure();
    await settle();
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await ready;
    expect(link.audioBlocked()).toBe(false);
    rooms.last().events.onAudioBlocked(true);
    expect(link.audioBlocked()).toBe(true);
    expect(changes).toHaveBeenCalled();
    const before = rooms.last().unlocked;
    link.unlockAudio();
    expect(rooms.last().unlocked).toBe(before + 1);
    rooms.last().events.onAudioBlocked(false);
    expect(link.audioBlocked()).toBe(false);
  });

  it("closes the room for good", async () => {
    const ready = link.ensure();
    await settle();
    rooms.last().agent = true;
    rooms.last().events.onAgentJoined();
    await ready;
    link.close();
    expect(rooms.last().closed).toBe(true);
    await expect(link.ensure()).rejects.toMatchObject({ failure: "closed" });
  });
});
