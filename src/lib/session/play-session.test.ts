// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, DEFAULT_AUDIO_LOAD_TIMEOUT_MS, loadChapter, LoadTimeoutError } from "@becan/player";
import { createMemoryLoader } from "@becan/player/testing";
import { chapterFiles, createTestStage } from "./live-rig.test-helper";
import { phaseOf } from "./screen-snapshot";
import { createPlayback, releasePlayback } from "./play-session";

/* jsdom has no media playback, so the page's audio element is a double that fires nothing by itself: a source never becomes playable, as on a stalled connection */
class SilentAudio extends EventTarget {
  src = "";
  preload = "";
  paused = true;
  ended = false;
  seeking = false;
  currentTime = 0;
  duration = Number.NaN;
  load() {
    this.paused = true;
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }
}

beforeEach(() => {
  vi.stubGlobal("Audio", SilentAudio);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("the page's audio clock", () => {
  it("is the runtime's own clock, with its load deadline: an audio file that never becomes playable ends the Session core in the connection-lost state", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const playback = createPlayback();
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    document.body.appendChild(svg);
    const loader = createMemoryLoader(chapterFiles());
    const session = createSession({
      stage: createTestStage(svg).stage, clock: playback.clock, loader, chapter: await loadChapter(loader), lang: "ar", pace: "standard", paces: ["standard"], resume: null,
    });
    /* The Greeting's own clip is the first audio the core loads */
    const greeting = session.greet().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(DEFAULT_AUDIO_LOAD_TIMEOUT_MS - 1);
    expect(session.snapshot()).toMatchObject({ loading: true, error: null });
    expect(phaseOf(session.snapshot())).toBe("connecting");

    await vi.advanceTimersByTimeAsync(1);
    expect(await greeting).toBeInstanceOf(LoadTimeoutError);
    expect(await greeting).toMatchObject({ kind: "audio" });
    expect(session.snapshot().error).toMatch(/audio load timed out/);
    expect(session.snapshot().loading).toBe(false);
    expect(phaseOf(session.snapshot())).toBe("cut");
    session.dispose();
    releasePlayback(playback);
  });

  it("ends a load still in flight quietly when the session is left, so nothing rejects at its deadline afterwards", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const playback = createPlayback();
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const loader = createMemoryLoader(chapterFiles());
    const session = createSession({
      stage: createTestStage(svg).stage, clock: playback.clock, loader, chapter: await loadChapter(loader), lang: "ar", pace: "standard", paces: ["standard"], resume: null,
    });
    const outcome = vi.fn();
    session.greet().then(() => outcome("resolved"), (error: unknown) => outcome(error));
    await vi.advanceTimersByTimeAsync(10_000);
    session.dispose();
    releasePlayback(playback);
    await vi.advanceTimersByTimeAsync(DEFAULT_AUDIO_LOAD_TIMEOUT_MS * 2);
    expect(outcome).toHaveBeenCalledExactlyOnceWith("resolved");
  });

  it("detaches the source when the session is left", () => {
    const playback = createPlayback();
    playback.audio.src = "https://cdn.example.com/a.mp3";
    releasePlayback(playback);
    expect(playback.audio.src).toBe("");
    expect(playback.audio.paused).toBe(true);
  });
});

describe("the stage fonts' address", () => {
  it("carries the vendored bcn-stage version, from the same place the folder's name comes from", async () => {
    const { STAGE_FONTS_URL } = await import("./play-session");
    const installed = JSON.parse((await import("node:fs")).readFileSync("node_modules/@becan/stage/package.json", "utf8")).version;
    expect(STAGE_FONTS_URL).toBe(`/stage-fonts/${installed}/`);
    expect(STAGE_FONTS_URL).not.toContain("undefined");
  });
});
