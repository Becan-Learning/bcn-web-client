/* The tutor room: the seam between the tutor link (`tutor-link.ts`) and LiveKit. The link does not know `livekit-client`; it takes a
   `RoomConnector` and deals only with `TutorRoom`, so the whole lifecycle is tested with a fake room. The real adapter is here,
   and `livekit-client` is loaded on the first call (not with the page).

   The contract (architecture §6.3): one room `ss_<sessionId>`; JSON text messages on three topics: `ask` (from the device),
   `tutor` (from the agent), and `stage` in both directions (live-answer operations from the agent, and the layout report from the device).
   The agent's voice is one audio track. The student's mic is one audio track that the device publishes muted and opens only between `open` and `send` or `cancel`
   (W6, web ADR 0003). */

import { LateLoadError, lateImport } from "./late-load";
import { SILENT_WAV } from "./silent-wav";
import { createOrderedDelivery } from "./ordered-delivery";

/** The topics the device publishes on. */
export type PublishTopic = "ask" | "stage";

/** What the room reports to the link. `raw` is what was decoded from JSON, before the contract check. */
export type RoomEvents = {
  onTutor(raw: unknown): void;
  onStage(raw: unknown): void;
  onAgentJoined(): void;
  onAgentLeft(): void;
  /** The connection to the room dropped (not called after the device's own `disconnect()`). */
  onDisconnected(): void;
  /** The autoplay policy blocks (or no longer blocks) the agent's voice */
  onAudioBlocked(blocked: boolean): void;
};

/**
 * The agent's audio element, created and opened **inside the student's press** before any waiting (Safari requires this): a short silent clip keeps it
 * open, then the agent's track is attached to it when it arrives. It lives as long as the link and does not follow a particular room.
 */
export function createAgentAudio(): HTMLAudioElement {
  const element = new Audio();
  element.hidden = true;
  element.src = SILENT_WAV;
  document.body.appendChild(element);
  element.play().catch(() => undefined);
  return element;
}

/** Why the mic was not opened: permission denied, no device (or no `getUserMedia` in an insecure context), or the mic is busy or could not be opened. */
export type MicFailure = "denied" | "no-device" | "busy";

export class MicError extends Error {
  constructor(readonly failure: MicFailure) {
    super(`The microphone failed: ${failure}`);
  }
}

/** The mic track as the link sees it. `setLive(false)` mutes it (no sound goes out), and `stop()` ends the capture so the browser's indicator goes off. */
export interface MicTrack {
  setLive(live: boolean): Promise<void>;
  stop(): void;
}

/** Captures the mic; called **synchronously inside the student's press** (Safari) and rejects with `MicError`. */
export type MicSource = () => Promise<MicTrack>;

export interface TutorRoom {
  /** Is the agent in the room now? */
  readonly agentPresent: boolean;
  /** Sends a text message (JSON) on the topic. */
  publish(topic: PublishTopic, json: string): Promise<void>;
  /** Opens the audio if the autoplay policy blocked it: called directly from a student's press (focusing the box, sending, the «اضغط لتسمع» (Press to listen) button). */
  unlockAudio(): void;
  /** Publishes the mic track (muted) in the room, and returns when the worker has subscribed to it or after a short timeout. */
  publishMic(mic: MicTrack): Promise<void>;
  /** Withdraws the track from the room; safe if it was not published or was withdrawn before. */
  unpublishMic(mic: MicTrack): Promise<void>;
  /** Mutes the agent's voice or restores it (after «كمّل» (Continue) what remains of an answer being spoken is muted). */
  setSilenced(silenced: boolean): void;
  disconnect(): void;
}

export type RoomConnector = (
  join: { serverUrl: string; token: string; /** The agent's audio element opened in the press, if one was prepared */ audio?: HTMLMediaElement },
  events: RoomEvents,
) => Promise<TutorRoom>;

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const MIC_CONSTRAINTS: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
/** The longest wait for the worker to subscribe to the published track: if it starts speaking before then, its beginning is lost */
const MIC_SUBSCRIBE_GRACE_MS = 1500;

/** A `getUserMedia` error to a reason the student understands */
export function micFailureOf(error: unknown): MicFailure {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError") return "no-device";
  return "busy";
}

/** `livekit-client` is loaded on the first use, not with the page; a failed load is a `LateLoadError` (the screen offers a reload) */
const loadLivekit = () => lateImport("livekit-client", () => import("livekit-client"));

type LivekitMic = MicTrack & { native: import("livekit-client").LocalAudioTrack };

/**
 * Captures the mic with `getUserMedia` directly (its call is synchronous inside the press, before `livekit-client` loads) then wraps it in a LiveKit track.
 * Muted when handed over; and `stop()` ends the capture so the browser's indicator does not stay on.
 */
export const acquireLivekitMic: MicSource = () => {
  const devices = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
  if (!devices?.getUserMedia) return Promise.reject(new MicError("no-device"));
  return devices.getUserMedia({ audio: MIC_CONSTRAINTS }).then(
    async (stream) => {
      const stop = () => {
        for (const track of stream.getTracks()) track.stop();
      };
      try {
        const [media] = stream.getAudioTracks();
        if (!media) throw new MicError("no-device");
        const { LocalAudioTrack } = await loadLivekit();
        const native = new LocalAudioTrack(media, MIC_CONSTRAINTS, true);
        const mic: LivekitMic = {
          native,
          setLive: async (live) => {
            await (live ? native.unmute() : native.mute());
          },
          stop: () => {
            native.stop();
            stop();
          },
        };
        await mic.setLive(false);
        return mic;
      } catch (error) {
        stop();
        throw error instanceof MicError || error instanceof LateLoadError ? error : new MicError("busy");
      }
    },
    (error: unknown) => {
      throw new MicError(micFailureOf(error));
    },
  );
};

/** The real adapter over `livekit-client`. */
export const connectLivekitRoom: RoomConnector = async ({ serverUrl, token, audio }, events) => {
  const { Room, RoomEvent, ParticipantEvent, ParticipantKind, Track } = await loadLivekit();
  const room = new Room({ adaptiveStream: false, dynacast: false });
  /** Elements the adapter created itself (removed with it); the element prepared in the press is owned by the link */
  const own = new Set<HTMLMediaElement>();
  const elements = () => (audio ? [audio, ...own] : [...own]);
  let silenced = false;
  let leaving = false;
  const isAgent = (participant: { kind: unknown }) => participant.kind === ParticipantKind.AGENT;

  /* Messages on the two topics are delivered in the order their streams opened (the worker's send order), not in the order their reads finish: a live-answer operation is applied
     on arrival and nobody reorders it afterwards */
  const inOrder = createOrderedDelivery();
  const listen = (topic: "tutor" | "stage", deliver: (raw: unknown) => void) =>
    room.registerTextStreamHandler(topic, (reader) => {
      inOrder(
        reader.readAll(),
        (text) => {
          const raw = parse(text);
          if (raw !== undefined) deliver(raw);
        },
        (error) => console.error(`Reading a ${topic} message failed`, error),
      );
    });
  listen("tutor", events.onTutor);
  listen("stage", events.onStage);

  room.on(RoomEvent.TrackSubscribed, (track) => {
    if (track.kind !== Track.Kind.Audio) return;
    const element = audio ? track.attach(audio) : track.attach();
    element.muted = silenced;
    if (element !== audio) {
      element.hidden = true;
      document.body.appendChild(element);
      own.add(element);
    }
  });
  room.on(RoomEvent.TrackUnsubscribed, (track) => {
    for (const element of track.detach()) {
      if (element === audio) continue;
      own.delete(element);
      element.remove();
    }
  });
  room.on(RoomEvent.AudioPlaybackStatusChanged, () => events.onAudioBlocked(!room.canPlaybackAudio));
  room.on(RoomEvent.ParticipantConnected, (participant) => {
    if (isAgent(participant)) events.onAgentJoined();
  });
  room.on(RoomEvent.ParticipantDisconnected, (participant) => {
    if (isAgent(participant)) events.onAgentLeft();
  });
  room.on(RoomEvent.Disconnected, () => {
    for (const element of own) element.remove();
    own.clear();
    if (!leaving) events.onDisconnected();
  });

  try {
    await room.connect(serverUrl, token);
  } catch (error) {
    /* The connection failed: the library shuts its engine down but the room stays alive with its `devicechange` listener (removed by `dispose`) and `disconnect` is not called on it. They are released here
       so a room does not pile up per attempt, and then the error reaches the link as it was */
    await room.disconnect().catch(() => undefined);
    await room.dispose().catch(() => undefined);
    throw error;
  }
  if (!room.canPlaybackAudio) events.onAudioBlocked(true);

  return {
    get agentPresent() {
      return [...room.remoteParticipants.values()].some(isAgent);
    },
    async publish(topic, json) {
      await room.localParticipant.sendText(json, { topic });
    },
    unlockAudio() {
      for (const element of elements()) element.play().catch(() => undefined);
      room.startAudio().then(() => events.onAudioBlocked(!room.canPlaybackAudio), () => undefined);
    },
    async publishMic(mic) {
      const { native } = mic as LivekitMic;
      const { localParticipant } = room;
      let finish = () => {};
      const subscribed = new Promise<void>((resolve) => {
        const timer = setTimeout(finish, MIC_SUBSCRIBE_GRACE_MS);
        const on = (publication: { track?: unknown }) => {
          if (publication.track === native) finish();
        };
        finish = () => {
          clearTimeout(timer);
          localParticipant.off(ParticipantEvent.LocalTrackSubscribed, on);
          resolve();
        };
        localParticipant.on(ParticipantEvent.LocalTrackSubscribed, on);
      });
      try {
        await localParticipant.publishTrack(native, { source: Track.Source.Microphone });
      } catch (error) {
        finish();
        throw error;
      }
      await subscribed;
    },
    async unpublishMic(mic) {
      const { native } = mic as LivekitMic;
      await room.localParticipant.unpublishTrack(native, false).catch(() => undefined);
    },
    setSilenced(value) {
      silenced = value;
      for (const element of elements()) element.muted = value;
    },
    disconnect() {
      leaving = true;
      void room.disconnect();
    },
  };
};
