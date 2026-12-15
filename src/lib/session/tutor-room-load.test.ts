// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { LateLoadError } from "./late-load";
import { acquireLivekitMic, connectLivekitRoom } from "./tutor-room";

/* `livekit-client` loads on first use: when its chunk does not load, both ways in say so with a `LateLoadError` (the screen offers a reload), not as a connection or mic failure. */
vi.mock("livekit-client", () => {
  throw new Error("Loading chunk failed");
});

const events = { onTutor() {}, onStage() {}, onAgentJoined() {}, onAgentLeft() {}, onDisconnected() {}, onAudioBlocked() {} };

describe("livekit-client that fails to load", () => {
  it("rejects joining a room with a LateLoadError", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(connectLivekitRoom({ serverUrl: "wss://lk", token: "t" }, events)).rejects.toBeInstanceOf(LateLoadError);
  });

  it("rejects the mic with a LateLoadError (not `busy`) and stops the capture it had made", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }], getAudioTracks: () => [{}] };
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn(async () => stream) } });
    await expect(acquireLivekitMic()).rejects.toBeInstanceOf(LateLoadError);
    expect(stop).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
