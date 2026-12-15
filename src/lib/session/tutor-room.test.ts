// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomEvents } from "./tutor-room";

/* A fake `livekit-client`: a room that records what is called on it, and the connection is rejected or succeeds depending on the test */
const rooms = vi.hoisted(() => ({ made: [] as { connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }[], connect: vi.fn(async (): Promise<void> => {}), releaseFails: false }));
vi.mock("livekit-client", () => {
  class Room {
    connect = rooms.connect;
    disconnect = vi.fn(async () => { if (rooms.releaseFails) throw new Error("disconnect failed"); });
    dispose = vi.fn(async () => { if (rooms.releaseFails) throw new Error("dispose failed"); });
    canPlaybackAudio = true;
    remoteParticipants = new Map();
    constructor() { rooms.made.push(this as never); }
    on() { return this; }
    registerTextStreamHandler() {}
  }
  return {
    Room,
    RoomEvent: { TrackSubscribed: "a", TrackUnsubscribed: "b", AudioPlaybackStatusChanged: "c", ParticipantConnected: "d", ParticipantDisconnected: "e", Disconnected: "f" },
    ParticipantEvent: {},
    ParticipantKind: { AGENT: 4 },
    Track: { Kind: { Audio: "audio" }, Source: { Microphone: "mic" } },
  };
});

import { connectLivekitRoom } from "./tutor-room";

const events: RoomEvents = { onTutor() {}, onStage() {}, onAgentJoined() {}, onAgentLeft() {}, onDisconnected() {}, onAudioBlocked() {} };

beforeEach(() => {
  rooms.made.length = 0;
  rooms.connect.mockReset().mockResolvedValue(undefined);
  rooms.releaseFails = false;
});

describe("connectLivekitRoom", () => {
  it("releases the Room and passes the error on when connecting is refused", async () => {
    rooms.connect.mockRejectedValueOnce(new Error("could not connect"));
    await expect(connectLivekitRoom({ serverUrl: "wss://lk", token: "t" }, events)).rejects.toThrow("could not connect");
    expect(rooms.made).toHaveLength(1);
    expect(rooms.made[0].disconnect).toHaveBeenCalledOnce();
    expect(rooms.made[0].dispose).toHaveBeenCalledOnce();
  });

  it("does not release a Room that connected", async () => {
    const room = await connectLivekitRoom({ serverUrl: "wss://lk", token: "t" }, events);
    expect(rooms.made[0].disconnect).not.toHaveBeenCalled();
    expect(rooms.made[0].dispose).not.toHaveBeenCalled();
    room.disconnect();
    expect(rooms.made[0].disconnect).toHaveBeenCalledOnce();
  });

  it("still fails with the connection error when releasing the Room fails too", async () => {
    rooms.releaseFails = true;
    rooms.connect.mockRejectedValueOnce(new Error("could not connect"));
    await expect(connectLivekitRoom({ serverUrl: "wss://lk", token: "t" }, events)).rejects.toThrow("could not connect");
  });
});
