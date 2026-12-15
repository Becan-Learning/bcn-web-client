import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LateLoadError } from "./late-load";
import type { DispatchOutcome } from "./tutor-dispatch";
import { createTutorLink, TutorLinkError, type TutorLink } from "./tutor-link";
import { MicError, type MicTrack, type RoomEvents, type TutorRoom } from "./tutor-room";

/** A fake room: the test controls the agent's arrival, its departure and the connection dropping */
function fakeRooms() {
  const rooms: { events: RoomEvents; audio?: HTMLMediaElement; agent: boolean; sent: { topic: string; json: string }[]; silenced: boolean; unlocked: number; closed: boolean; mics: MicTrack[]; unpublished: MicTrack[]; log: string[]; join: { serverUrl: string; token: string; audio?: HTMLMediaElement } }[] = [];
  /** What publishing the mic does in the fake room; the test replaces it to slow it down or make it fail */
  const mic = { publish: async (): Promise<void> => {} };
  const connect = vi.fn(async (join: { serverUrl: string; token: string; audio?: HTMLMediaElement }, events: RoomEvents): Promise<TutorRoom> => {
    const state = { events, audio: join.audio, agent: false, sent: [] as { topic: string; json: string }[], silenced: false, unlocked: 0, closed: false, mics: [] as MicTrack[], unpublished: [] as MicTrack[], log: [] as string[], join };
    rooms.push(state);
    return {
      get agentPresent() { return state.agent; },
      publish: async (topic, json) => { state.sent.push({ topic, json }); },
      unlockAudio: () => { state.unlocked += 1; },
      publishMic: async (track) => { state.log.push("publish"); state.mics.push(track); await mic.publish(); },
      unpublishMic: async (track) => { state.log.push("unpublish"); state.unpublished.push(track); },
      setSilenced: (value) => { state.silenced = value; },
      disconnect: () => { state.closed = true; },
    };
  });
  return { rooms, connect, mic, last: () => rooms[rooms.length - 1]! };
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

  /** Lets the promise chain (the call, the join) run */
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

  describe("the tutor gone", () => {
    const joined = async () => {
      const ready = link.ensure();
      await settle();
      const room = rooms.last();
      room.agent = true;
      room.events.onAgentJoined();
      await ready;
      return room;
    };

    it.each(["onAgentLeft", "onDisconnected"] as const)("is told once when the room says %s", async (event) => {
      const room = await joined();
      const gone = vi.fn();
      link.onGone(gone);
      room.events[event]();
      expect(gone).toHaveBeenCalledOnce();
      /* The old room's late events are not a second departure */
      room.events.onAgentLeft();
      room.events.onDisconnected();
      expect(gone).toHaveBeenCalledOnce();
    });

    it("is not told when the Session closes the link itself, nor after the listener is removed", async () => {
      await joined();
      const gone = vi.fn();
      const off = link.onGone(gone);
      off();
      rooms.last().events.onAgentLeft();
      expect(gone).not.toHaveBeenCalled();

      const again = vi.fn();
      link.onGone(again);
      await joined();
      link.close();
      expect(again).not.toHaveBeenCalled();
    });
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

  it("fails with `load` when livekit-client does not load, so the screen offers a reload", async () => {
    rooms.connect.mockRejectedValueOnce(new LateLoadError("livekit-client"));
    const caught = link.ensure().catch((error: unknown) => error);
    await settle();
    expect(await caught).toMatchObject({ failure: "load" });
    expect(link.state()).toEqual({ state: "failed", failure: "load" });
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

  describe("the microphone", () => {
    /** A fake track: records everything done to it, including whether it is live now and whether capture has started */
    function fakeMic() {
      const mic = {
        live: true,
        stopped: false,
        log: [] as string[],
        setLive: vi.fn(async (live: boolean) => { mic.live = live; mic.log.push(live ? "live" : "muted"); }),
        stop: vi.fn(() => { mic.stopped = true; mic.log.push("stop"); }),
      };
      return mic;
    }
    let mic: ReturnType<typeof fakeMic>;
    let acquire: ReturnType<typeof vi.fn<() => Promise<MicTrack>>>;
    let mics: TutorLink;
    beforeEach(() => {
      mic = fakeMic();
      acquire = vi.fn(async () => mic);
      mics = createTutorLink({ dispatch, connect: rooms.connect, agentWaitMs: 5_000, acquireMic: acquire });
    });
    const arrive = () => {
      rooms.last().agent = true;
      rooms.last().events.onAgentJoined();
    };

    it("captures the microphone and calls the tutor together, inside the call, and publishes the track muted once the agent is there", async () => {
      let liveWhenPublished: boolean | null = null;
      rooms.mic.publish = async () => { liveWhenPublished = mic.live; };
      const ready = mics.prepareMic();
      expect(acquire).toHaveBeenCalledOnce();
      await settle();
      expect(mics.state()).toEqual({ state: "getting-ready" });
      expect(rooms.last().mics).toEqual([]);
      arrive();
      expect(await ready).toBe(true);
      expect(rooms.last().mics).toEqual([mic]);
      /* Muted before it is published, and opened only on request */
      expect(mic.log).toEqual(["muted"]);
      expect(liveWhenPublished).toBe(false);
      expect(mic.live).toBe(false);
      expect(mic.stopped).toBe(false);
    });

    it("opens and mutes the published track on request, and stops it with the release", async () => {
      const ready = mics.prepareMic();
      await settle();
      arrive();
      await ready;
      await mics.setMicLive(true);
      expect(mic.live).toBe(true);
      await mics.setMicLive(false);
      expect(mic.live).toBe(false);
      mics.releaseMic();
      expect(mic.stopped).toBe(true);
      expect(rooms.last().unpublished).toEqual([mic]);
      /* With no track there is no effect and no error */
      await mics.setMicLive(true);
      mics.releaseMic();
      expect(mic.log).toEqual(["muted", "live", "muted", "stop"]);
    });

    it("takes a new capture every time: the previous one is stopped before the next", async () => {
      const first = mics.prepareMic();
      await settle();
      arrive();
      await first;
      const next = fakeMic();
      acquire.mockResolvedValueOnce(next);
      expect(await mics.prepareMic()).toBe(true);
      expect(mic.stopped).toBe(true);
      expect(next.stopped).toBe(false);
      expect(rooms.last().mics).toEqual([mic, next]);
    });

    it.each([["denied"], ["no-device"], ["busy"]] as const)("fails with a %s microphone at once, while the tutor is still arriving", async (failure) => {
      acquire.mockRejectedValueOnce(new MicError(failure));
      const caught = mics.prepareMic().catch((error: unknown) => error);
      await settle();
      expect(await caught).toMatchObject({ failure });
      expect(rooms.last().mics).toEqual([]);
    });

    it("has no microphone at all without a source", async () => {
      const bare = createTutorLink({ dispatch, connect: rooms.connect, agentWaitMs: 5_000 });
      const caught = bare.prepareMic().catch((error: unknown) => error);
      await settle();
      expect(await caught).toMatchObject({ failure: "no-device" });
    });

    it("stops a capture that arrives after the tutor could not be reached, and reports the tutor's failure", async () => {
      dispatch.mockResolvedValueOnce({ kind: "failed" });
      const caught = mics.prepareMic().catch((error: unknown) => error);
      await settle();
      expect(await caught).toMatchObject({ failure: "unavailable" });
      expect(mic.stopped).toBe(true);
      expect(rooms.rooms).toHaveLength(0);
    });

    it("ends a preparation the student released: the capture stops and nothing is published", async () => {
      const ready = mics.prepareMic();
      await settle();
      mics.releaseMic();
      arrive();
      expect(await ready).toBe(false);
      expect(mic.stopped).toBe(true);
      expect(rooms.last().mics).toEqual([]);
    });

    it("stops a capture the student cancels while the tutor is still arriving, at once", async () => {
      const ready = mics.prepareMic();
      await settle();
      expect(mic.stopped).toBe(false);
      mics.releaseMic();
      expect(mic.stopped).toBe(true);
      arrive();
      expect(await ready).toBe(false);
      expect(rooms.last().mics).toEqual([]);
    });

    it("stops a capture that arrives after the student cancelled", async () => {
      let give!: (track: MicTrack) => void;
      acquire.mockImplementationOnce(() => new Promise<MicTrack>((resolve) => { give = resolve; }));
      const ready = mics.prepareMic();
      await settle();
      mics.releaseMic();
      give(mic);
      arrive();
      await settle();
      expect(mic.stopped).toBe(true);
      expect(await ready).toBe(false);
    });

    it("releases a handle's mic only: a newer mic is left alone", async () => {
      const first = mics.prepareMic();
      await settle();
      arrive();
      await first;
      const old = mics.micHandle();
      const next = fakeMic();
      acquire.mockResolvedValueOnce(next);
      await mics.prepareMic();
      mics.releaseMic(old!);
      expect(next.stopped).toBe(false);
      expect(mics.micHandle()).not.toBe(old);
      mics.releaseMic(mics.micHandle()!);
      expect(next.stopped).toBe(true);
    });

    it("withdraws a track the student released while it was being published", async () => {
      let finish!: () => void;
      rooms.mic.publish = () => new Promise<void>((resolve) => { finish = resolve; });
      const ready = mics.prepareMic();
      await settle();
      arrive();
      await settle();
      expect(rooms.last().mics).toEqual([mic]);
      mics.releaseMic();
      finish();
      expect(await ready).toBe(false);
      expect(mic.stopped).toBe(true);
      expect(rooms.last().unpublished).toContain(mic);
    });

    it("stops the capture and says so when the agent leaves while the microphone is published", async () => {
      const lost = vi.fn();
      mics.onMicLost(lost);
      const ready = mics.prepareMic();
      await settle();
      arrive();
      await ready;
      await mics.setMicLive(true);
      rooms.last().events.onAgentLeft();
      expect(mic.stopped).toBe(true);
      expect(lost).toHaveBeenCalledOnce();
    });

    it("stops the capture and says so when the connection drops, and when the Session closes", async () => {
      const lost = vi.fn();
      mics.onMicLost(lost);
      const ready = mics.prepareMic();
      await settle();
      arrive();
      await ready;
      rooms.last().events.onDisconnected();
      expect(mic.stopped).toBe(true);
      expect(lost).toHaveBeenCalledOnce();

      const next = fakeMic();
      acquire.mockResolvedValueOnce(next);
      const again = mics.prepareMic();
      await settle();
      arrive();
      await again;
      mics.close();
      expect(next.stopped).toBe(true);
    });

    it("does not report a release the student asked for as a loss", async () => {
      const lost = vi.fn();
      mics.onMicLost(lost);
      const ready = mics.prepareMic();
      await settle();
      arrive();
      await ready;
      mics.releaseMic();
      expect(lost).not.toHaveBeenCalled();
    });

    it("fails the preparation when publishing the track fails, with nothing left capturing", async () => {
      rooms.mic.publish = async () => { throw new Error("no permission to publish"); };
      const caught = mics.prepareMic().catch((error: unknown) => error);
      await settle();
      arrive();
      expect(await caught).toMatchObject({ failure: "unavailable" });
      expect(mic.stopped).toBe(true);
    });
  });
});
