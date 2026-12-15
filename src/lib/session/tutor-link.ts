import { LateLoadError } from "./late-load";
import type { DispatchOutcome } from "./tutor-dispatch";
import { MicError, type MicSource, type MicTrack, type PublishTopic, type RoomConnector, type TutorRoom } from "./tutor-room";

/* The tutor link: the room's lifecycle from the device's side (ADR 0003: the agent comes at the student's intent and leaves after about 60 seconds idle).

   - `ensure()` on focusing the text box or sending: if the agent is in the room, nothing; otherwise call the dispatcher (the server guarantees
     a single running agent), then join with the token and wait for the agent to arrive. Messages sent before it arrives are lost, so sending waits for it.
   - The agent left (idle) or the connection dropped: the room is closed on our side too so we are not left connected with no agent, and the next call starts afresh.
     Both tell `onGone`, so an answer still playing ends (the core's `tutorGone()`) and a question still waiting for its first reply fails at once.
   - The mic (W6): `prepareMic()` captures it (permission) and calls the tutor together, then publishes the track **muted**; `setMicLive()` opens and mutes it;
     `releaseMic()` withdraws it and stops the capture. No capture lingers outside a spoken question: the room dropping stops it and `onMicLost` reports it.
   - It does not know `livekit-client`: the room comes from the injected `RoomConnector` and the mic from the injected `MicSource`. */

/** `load`: `livekit-client` did not load (a deploy may have removed its chunk); only a page reload recovers, so the screen offers that instead of a retry */
export type LinkFailure = "closed" | "unavailable" | "signed-out" | "timeout" | "load";

export class TutorLinkError extends Error {
  constructor(readonly failure: LinkFailure) {
    super(`The tutor link failed: ${failure}`);
  }
}

export type LinkState = { state: "idle" | "getting-ready" | "ready" } | { state: "failed"; failure: LinkFailure };

/** The mic published now, identified at withdrawal: withdrawing an old question's mic does not touch a newer question's mic */
export type MicHandle = object;

export type TutorLink = {
  state(): LinkState;
  subscribe(listener: () => void): () => void;
  /** The autoplay policy is blocking the agent's voice now: «اضغط لتسمع» (Press to listen) is shown and its button calls `unlockAudio()` */
  audioBlocked(): boolean;
  /** Opens the agent's voice; called directly inside the student's press */
  unlockAudio(): void;
  /** Returns when the agent is in the room, or rejects with `TutorLinkError`. Concurrent calls share one attempt. */
  ensure(): Promise<void>;
  /** A message to the agent; rejects if there is no room. */
  publish(topic: PublishTopic, message: unknown): Promise<void>;
  onTutor(listener: (raw: unknown) => void): () => void;
  onStage(listener: (raw: unknown) => void): () => void;
  /** Mutes the agent's voice (the discussion ended) or restores it (a new discussion). */
  setSilenced(silenced: boolean): void;
  /**
   * Captures the mic and calls the tutor (`ensure()`) together, then publishes the track muted. Returns `true` when it becomes ready and `false` if
   * it was withdrawn in the meantime (`releaseMic()` or the room dropped); rejects with `MicError` (permission, no device, busy) or `TutorLinkError`.
   * Called inside the student's press: everything to do with permission and audio starts synchronously.
   */
  prepareMic(): Promise<boolean>;
  /** Opens the mic (audible) or mutes it. No effect with no track. */
  setMicLive(live: boolean): Promise<void>;
  /** The mic published now (or null), so that exactly it can be withdrawn later. */
  micHandle(): MicHandle | null;
  /**
   * Withdraws the track from the room and stops the capture (the browser's indicator goes off), and ends any running `prepareMic()`, and whatever was captured but not published yet.
   * Safe at any time. With `handle`: it withdraws only that mic, and if another mic replaced it there is no effect.
   */
  releaseMic(handle?: MicHandle): void;
  /** The room dropped while the track was published (the agent left, the connection dropped or the session ended): the capture was stopped. */
  onMicLost(listener: () => void): () => void;
  /** The tutor is gone: the agent left the room or the room dropped. Not told for `close()`, nor for a room that was already replaced. */
  onGone(listener: () => void): () => void;
  /** End of the session or leaving the screen: closes the room, and every `ensure()` after it is rejected. */
  close(): void;
};

export type TutorLinkOptions = {
  dispatch: () => Promise<DispatchOutcome>;
  connect: RoomConnector;
  /** The longest wait for the agent to arrive after joining (30 seconds by default). */
  agentWaitMs?: number;
  /**
   * Prepares the agent's audio element and opens it: called **synchronously inside the student's press** at the first `ensure()` before any waiting (Safari),
   * and passed to the adapter to attach the track to it. The link owns it and empties it at `close()`.
   */
  prepareAudio?: () => HTMLMediaElement;
  /** Captures the mic for the spoken question; without it there is no mic (`prepareMic()` rejects `no-device`). */
  acquireMic?: MicSource;
};

const FAILURE: Record<Exclude<DispatchOutcome["kind"], "ok">, LinkFailure> = {
  "signed-out": "signed-out",
  closed: "closed",
  failed: "unavailable",
};

export function createTutorLink({ dispatch, connect, agentWaitMs = 30_000, prepareAudio, acquireMic }: TutorLinkOptions): TutorLink {
  let room: TutorRoom | null = null;
  /** Each attempt's room has a number; events of an old room after it was closed do not count. */
  let generation = 0;
  let pending: Promise<void> | null = null;
  let closed = false;
  let silenced = false;
  let current: LinkState = { state: "idle" };
  let audio: HTMLMediaElement | null = null;
  let blocked = false;
  let arrival: { resolve(): void; reject(error: TutorLinkError): void } | null = null;
  const listeners = new Set<() => void>();
  const micListeners = new Set<() => void>();
  const goneListeners = new Set<() => void>();
  /** The mic published now, and its room. `micGen` changes with every withdrawal and so invalidates a running `prepareMic()`. */
  let mic: { track: MicTrack; room: TutorRoom } | null = null;
  /** What was captured but not yet published (waiting for the tutor to arrive): recorded the moment it arrives so a withdrawal stops it at once */
  let capturing: MicTrack | null = null;
  let micGen = 0;
  const tutorListeners = new Set<(raw: unknown) => void>();
  const stageListeners = new Set<(raw: unknown) => void>();

  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  const set = (next: LinkState) => {
    current = next;
    notify();
  };
  const setBlocked = (value: boolean) => {
    if (blocked === value) return;
    blocked = value;
    notify();
  };

  /** Withdraws the mic and stops the capture; `lost`: it was the room that dropped, not the student, so the listeners are told */
  const endMic = (lost: boolean) => {
    micGen += 1;
    capturing?.stop();
    capturing = null;
    const held = mic;
    mic = null;
    if (!held) return;
    held.track.stop();
    void held.room.unpublishMic(held.track).catch(() => undefined);
    if (lost) for (const listener of [...micListeners]) listener();
  };

  const drop = () => {
    generation += 1;
    endMic(true);
    const old = room;
    room = null;
    old?.disconnect();
    setBlocked(false);
  };

  const tellGone = () => {
    for (const listener of [...goneListeners]) listener();
  };

  const eventsFor = (gen: number) => ({
    onTutor: (raw: unknown) => {
      if (gen === generation) for (const listener of [...tutorListeners]) listener(raw);
    },
    onStage: (raw: unknown) => {
      if (gen === generation) for (const listener of [...stageListeners]) listener(raw);
    },
    onAgentJoined: () => {
      if (gen === generation) arrival?.resolve();
    },
    onAgentLeft: () => {
      if (gen !== generation) return;
      drop();
      if (!pending && !closed) set({ state: "idle" });
      tellGone();
    },
    onAudioBlocked: (value: boolean) => {
      if (gen === generation) setBlocked(value);
    },
    onDisconnected: () => {
      if (gen !== generation) return;
      generation += 1;
      endMic(true);
      room = null;
      arrival?.reject(new TutorLinkError("unavailable"));
      if (!pending && !closed) set({ state: "idle" });
      tellGone();
    },
  });

  const waitForAgent = () =>
    new Promise<void>((resolve, reject) => {
      if (room?.agentPresent) return resolve();
      const timer = setTimeout(() => {
        arrival = null;
        reject(new TutorLinkError("timeout"));
      }, agentWaitMs);
      arrival = {
        resolve: () => {
          clearTimeout(timer);
          arrival = null;
          resolve();
        },
        reject: (error) => {
          clearTimeout(timer);
          arrival = null;
          reject(error);
        },
      };
    });

  const join = async () => {
    set({ state: "getting-ready" });
    try {
      const outcome = await dispatch();
      if (closed) throw new TutorLinkError("closed");
      if (outcome.kind !== "ok") throw new TutorLinkError(FAILURE[outcome.kind]);
      if (!room) {
        const gen = (generation += 1);
        const joined = await connect({ serverUrl: outcome.serverUrl, token: outcome.token, ...(audio ? { audio } : {}) }, eventsFor(gen));
        if (closed || gen !== generation) {
          joined.disconnect();
          throw new TutorLinkError(closed ? "closed" : "unavailable");
        }
        room = joined;
        room.setSilenced(silenced);
      }
      room.unlockAudio();
      await waitForAgent();
      set({ state: "ready" });
    } catch (error) {
      const failure = error instanceof TutorLinkError ? error.failure : error instanceof LateLoadError ? "load" : "unavailable";
      if (failure === "timeout" || failure === "unavailable") drop();
      if (!closed) set({ state: "failed", failure });
      if (!(error instanceof TutorLinkError) && !(error instanceof LateLoadError)) console.error("Joining the tutor's room failed", error);
      throw error instanceof TutorLinkError ? error : new TutorLinkError(failure);
    }
  };

  const ensure = () => {
    if (closed) return Promise.reject(new TutorLinkError("closed"));
    /* Everything to do with audio runs here synchronously, before any waiting: we are inside the student's press */
    audio ??= prepareAudio?.() ?? null;
    room?.unlockAudio();
    if (!pending && room?.agentPresent) {
      if (current.state !== "ready") set({ state: "ready" });
      return Promise.resolve();
    }
    pending ??= join().finally(() => {
      pending = null;
    });
    return pending;
  };

  const prepareMic = async (): Promise<boolean> => {
    endMic(false);
    const gen = micGen;
    /* Capture and the call start together inside the press (the permission window hides the wait for the tutor and vice versa) */
    const acquiring = (acquireMic ? acquireMic() : Promise.reject(new MicError("no-device"))).then((got) => {
      /* Withdrawn before the capture arrived: it is stopped here; otherwise it is recorded so the next withdrawal stops it at once, not after the tutor arrives */
      if (gen === micGen) capturing = got;
      else got.stop();
      return got;
    });
    const joined = ensure();
    let track: MicTrack;
    try {
      [track] = await Promise.all([acquiring, joined]);
    } catch (error) {
      /* Whichever fails first is reported at once (the student does not wait for the other); whatever is captured after that is stopped */
      acquiring.then((late) => {
        late.stop();
        if (capturing === late) capturing = null;
      }, () => undefined);
      if (error instanceof LateLoadError) throw new TutorLinkError("load");
      throw error instanceof MicError || error instanceof TutorLinkError ? error : new MicError("busy");
    }
    if (gen !== micGen) {
      track.stop();
      return false;
    }
    const target = room;
    if (!target) {
      track.stop();
      throw new TutorLinkError("unavailable");
    }
    if (capturing === track) capturing = null;
    mic = { track, room: target };
    try {
      await track.setLive(false);
      await target.publishMic(track);
    } catch (error) {
      const mine = gen === micGen;
      if (mine) endMic(false);
      else void target.unpublishMic(track).catch(() => undefined);
      if (!mine) return false;
      console.error("Publishing the microphone failed", error);
      throw new TutorLinkError("unavailable");
    }
    if (gen !== micGen) {
      /* Withdrawn during publishing: what was published is withdrawn */
      void target.unpublishMic(track).catch(() => undefined);
      return false;
    }
    return true;
  };

  return {
    state: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    audioBlocked: () => blocked,
    unlockAudio() {
      room?.unlockAudio();
    },
    ensure,
    prepareMic,
    async setMicLive(live) {
      await mic?.track.setLive(live);
    },
    micHandle: () => mic,
    releaseMic(handle) {
      if (handle !== undefined && handle !== mic) return;
      endMic(false);
    },
    onMicLost(listener) {
      micListeners.add(listener);
      return () => micListeners.delete(listener);
    },
    onGone(listener) {
      goneListeners.add(listener);
      return () => goneListeners.delete(listener);
    },
    async publish(topic, message) {
      if (!room) throw new TutorLinkError("unavailable");
      await room.publish(topic, JSON.stringify(message));
    },
    onTutor(listener) {
      tutorListeners.add(listener);
      return () => tutorListeners.delete(listener);
    },
    onStage(listener) {
      stageListeners.add(listener);
      return () => stageListeners.delete(listener);
    },
    setSilenced(value) {
      silenced = value;
      room?.setSilenced(value);
    },
    close() {
      if (closed) return;
      closed = true;
      arrival?.reject(new TutorLinkError("closed"));
      drop();
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.srcObject = null;
        audio.remove();
        audio = null;
      }
      listeners.clear();
      micListeners.clear();
      goneListeners.clear();
    },
  };
}
