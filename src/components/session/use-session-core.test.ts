// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import type { SessionEvent, SessionSnapshot } from "@becan/player";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProgressFeed } from "@/lib/session/screen-snapshot";
import { inLesson, playback } from "@/lib/session/snapshot.test-helper";
import { startPlayback } from "@/lib/session/play-session";
import { loadRoomContract } from "@/lib/session/room-contract";
import { startSessionCore, type CoreListeners, type CoreSetup } from "@/lib/session/session-core";
import { useSessionCore } from "./use-session-core";

/* The core and what is created and destroyed with it, without the screen: the order of creation and destruction, what reaches the screen from the snapshots, and what stays after "حاول مرة ثانية" (Try again). */

const log = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("@/lib/session/play-session", () => ({ startPlayback: vi.fn() }));
vi.mock("@/lib/session/room-contract", () => ({ loadRoomContract: vi.fn(async () => ({ contract: true })) }));
vi.mock("@/lib/session/tutor-room", () => ({ connectLivekitRoom: vi.fn(), createAgentAudio: vi.fn(), acquireLivekitMic: vi.fn() }));
const tutor = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock("@/lib/session/tutor-dispatch", () => ({ callTutor: tutor.dispatch }));
const linkOptions = vi.hoisted(() => ({ current: null as null | { dispatch: () => Promise<unknown> } }));
vi.mock("@/lib/session/tutor-link", () => ({
  createTutorLink: vi.fn((options: { dispatch: () => Promise<unknown> }) => {
    log.calls.push("link");
    linkOptions.current = options;
    return { close: () => log.calls.push("link.close") };
  }),
}));
vi.mock("@/lib/session/ack-clip", () => ({ createAckPlayer: vi.fn(() => (log.calls.push("ack"), {})) }));
const askState = vi.hoisted(() => ({ turns: [], voice: { phase: "idle" }, blocked: null }));
vi.mock("@/lib/session/ask-flow", () => ({
  createAskFlow: vi.fn(() => (log.calls.push("flow"), { dispose: () => log.calls.push("flow.dispose"), subscribe: () => () => {}, state: () => askState })),
}));

/** A fake core that records what is asked of it, and the test sends its snapshots */
function fakeSession() {
  const listeners = new Set<(s: SessionSnapshot) => void>();
  let current = inLesson();
  return {
    subscribe: vi.fn((listener: (s: SessionSnapshot) => void) => {
      log.calls.push("subscribe");
      listeners.add(listener);
      return () => {
        log.calls.push("unsubscribe");
        listeners.delete(listener);
      };
    }),
    greet: vi.fn(async () => {
      log.calls.push("greet");
    }),
    snapshot: () => current,
    dispose: vi.fn(() => log.calls.push("dispose")),
    emit: (snap: SessionSnapshot) => {
      current = snap;
      for (const listener of [...listeners]) listener(snap);
    },
  };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup(over: Partial<CoreSetup> = {}): CoreSetup {
  return {
    loaded: { chapter: { lessons: [] }, loader: { audioUrl: () => "" } } as never,
    playback: { clock: { id: "clock" } } as never,
    svg: document.createElementNS("http://www.w3.org/2000/svg", "svg"),
    progress: createProgressFeed(),
    language: "Arabic",
    origins: { json: "/cdn", media: "https://cdn.example.com" },
    courseSlug: "calc",
    sessionId: "s1",
    from: { pace: "standard", paces: ["detailed", "standard", "revision"], resume: null, liveAnswers: { cap: 10, used: 0 } },
    explainThis: { ar: "اشرح", en: "Explain" },
    ...over,
  };
}

function listeners(): CoreListeners & { snapshots: SessionSnapshot[] } {
  const snapshots: SessionSnapshot[] = [];
  return {
    snapshots,
    session: (s) => log.calls.push(s ? "session" : "session(null)"),
    engine: (stage) => log.calls.push(stage ? "engine" : "engine(null)"),
    snapshot: (snap) => snapshots.push(snap),
    event: () => {},
    bind: () => {
      log.calls.push("bind");
      return () => log.calls.push("unbind");
    },
    ask: (ask) => log.calls.push(ask ? "ask" : "ask(null)"),
    loadFailed: () => log.calls.push("loadFailed"),
    signedOut: () => log.calls.push("signedOut"),
    stopping: () => log.calls.push("stopping"),
  };
}

let session: ReturnType<typeof fakeSession>;
beforeEach(() => {
  log.calls.length = 0;
  session = fakeSession();
  vi.mocked(startPlayback).mockImplementation((_loaded, options) => {
    log.calls.push("startPlayback");
    options.onStage?.({ id: "stage" } as never);
    return session as never;
  });
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("startSessionCore", () => {
  it("creates the core in order: the Session on the Stage, Session time, the snapshots, the Greeting, then Ask once the room contract is in", async () => {
    startSessionCore(setup(), listeners());
    expect(log.calls).toEqual(["startPlayback", "engine", "session", "bind", "subscribe", "greet", "link", "ack"]);
    await flush();
    expect(log.calls.slice(-2)).toEqual(["flow", "ask"]);
  });

  it("starts the Session from where it is told, on the Session's own audio clock and svg, in the Explanation language", () => {
    const from = { pace: "detailed" as const, paces: ["detailed", "standard"] as ("detailed" | "standard")[], resume: { lesson: "l1", topic: "t2", finished: false }, liveAnswers: { cap: 10, used: 3 } };
    const made = setup({ from, language: "English" });
    startSessionCore(made, listeners());
    expect(vi.mocked(startPlayback).mock.calls[0]).toEqual([made.loaded, expect.objectContaining({
      svg: made.svg, clock: made.playback.clock, language: "English", opened: from, courseId: "calc", origins: made.origins,
    })]);
  });

  it("tears it down in the opposite order, and Session time and the Session go last", async () => {
    const stop = startSessionCore(setup(), listeners());
    await flush();
    log.calls.length = 0;
    stop();
    expect(log.calls).toEqual(["engine(null)", "stopping", "flow.dispose", "link.close", "ask(null)", "unsubscribe", "unbind", "dispose", "session(null)"]);
  });

  it("does not build Ask when it is torn down before the room contract arrives", async () => {
    const stop = startSessionCore(setup(), listeners());
    stop();
    await flush();
    expect(log.calls).not.toContain("flow");
    expect(log.calls.filter((call) => call === "ask")).toEqual([]);
  });

  it("says Ask cannot arrive when the room contract fails to load, builds no Ask, and says nothing after teardown", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(loadRoomContract).mockRejectedValueOnce(new Error("Loading chunk failed"));
    startSessionCore(setup(), listeners());
    await flush();
    expect(log.calls).toContain("loadFailed");
    expect(log.calls).not.toContain("flow");
    expect(log.calls).not.toContain("ask");

    log.calls.length = 0;
    vi.mocked(loadRoomContract).mockRejectedValueOnce(new Error("Loading chunk failed"));
    const stop = startSessionCore(setup(), listeners());
    stop();
    await flush();
    expect(log.calls).not.toContain("loadFailed");
  });

  it("feeds the progress line every snapshot, and hands the screen only those that change what is seen", () => {
    const progress = createProgressFeed();
    const on = listeners();
    startSessionCore(setup({ progress }), on);
    const at = (positionMs: number) => inLesson({ playback: playback({ playing: true, positionMs, durationMs: 10_000 }) });
    session.emit(at(1_000));
    expect(progress.get()).toBeCloseTo(0.1);
    session.emit(at(2_000));
    expect(progress.get()).toBeCloseTo(0.2);
    expect(on.snapshots).toHaveLength(1);
    session.emit(inLesson({ topic: "b", playback: playback({ playing: true, positionMs: 2_000 }) }));
    expect(on.snapshots).toHaveLength(2);
  });

  it("says the student is signed out when the tutor's dispatch does", async () => {
    tutor.dispatch.mockResolvedValueOnce({ kind: "signed-out" });
    startSessionCore(setup(), listeners());
    await linkOptions.current!.dispatch();
    expect(log.calls).toContain("signedOut");
  });
});

describe("useSessionCore", () => {
  const opened = { sessionId: "s1", grantedSeconds: 1500, secondsLeft: 1500, sessionLimit: "session" as const, liveAnswers: { cap: 10, used: 0 }, resume: null, pace: "standard" as const, paces: ["detailed", "standard", "revision"] as ("detailed" | "standard" | "revision")[] };
  function mount(onEvent = vi.fn()) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const progress = createProgressFeed();
    const time = { bind: vi.fn(() => () => {}) };
    const explainThis = { current: { ar: "اشرح", en: "Explain" } };
    const signIn = { current: vi.fn() };
    const onStopping = vi.fn();
    const loaded = { chapter: { lessons: [] }, loader: { audioUrl: () => "" } } as never;
    const playbackHandle = { clock: { id: "clock" } } as never;
    const view = renderHook(() =>
      useSessionCore({
        loaded, playback: playbackHandle, svg, progress, language: "Arabic", origins: { json: "/cdn", media: "m" }, courseSlug: "calc", chapterNo: 3,
        opened, time, explainThis, signIn, onEvent, onStopping,
      }),
    );
    return { ...view, onEvent, onStopping, svg };
  }
  const eventsOf = (n: number) => vi.mocked(startPlayback).mock.calls[n]![1].onEvent as (event: SessionEvent) => void;

  it("starts from the opened Session, and passes every event on after keeping the Resume point and the Pace", () => {
    const { result, onEvent } = mount();
    expect(vi.mocked(startPlayback).mock.calls[0]![1].opened).toEqual({ pace: "standard", paces: opened.paces, resume: null, liveAnswers: opened.liveAnswers });
    const event = { type: "resume-point", resume: { lesson: "l1", topic: "t4", finished: false } } as SessionEvent;
    act(() => eventsOf(0)(event));
    expect(onEvent).toHaveBeenCalledWith(event);
    expect(result.current.session.current).toBe(session);
  });

  it("rebuilds the core in place on retry, from where it got to, on the same clock and svg, with no snapshot until the new one", () => {
    const { result, svg } = mount();
    act(() => session.emit(inLesson()));
    expect(result.current.snapshot).not.toBeNull();
    act(() => {
      eventsOf(0)({ type: "resume-point", resume: { lesson: "l1", topic: "t4", finished: false } } as SessionEvent);
      eventsOf(0)({ type: "pace", pace: "detailed" } as SessionEvent);
    });
    const first = vi.mocked(startPlayback).mock.calls[0]![1];
    act(() => result.current.retry());
    expect(result.current.snapshot).toBeNull();
    expect(session.dispose).toHaveBeenCalledTimes(1);
    const second = vi.mocked(startPlayback).mock.calls[1]![1];
    expect(second.opened).toEqual({ pace: "detailed", paces: opened.paces, resume: { lesson: "l1", topic: "t4", finished: false }, liveAnswers: opened.liveAnswers });
    expect(second.clock).toBe(first.clock);
    expect(second.svg).toBe(svg);
  });

  /* A core rebuilt for no reason replays the Greeting and restarts the Lesson: a new callback identity from the screen must not do it. */
  it("keeps the same core when the screen passes new callbacks, and calls the latest ones", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const fixed = {
      loaded: { chapter: { lessons: [] }, loader: { audioUrl: () => "" } } as never,
      playback: { clock: { id: "clock" } } as never,
      svg,
      progress: createProgressFeed(),
      language: "Arabic" as const,
      origins: { json: "/cdn", media: "m" },
      courseSlug: "calc",
      chapterNo: 3,
      opened,
      time: { bind: vi.fn(() => () => {}) },
      explainThis: { current: { ar: "اشرح", en: "Explain" } },
      signIn: { current: vi.fn() },
    };
    const first = { onEvent: vi.fn(), onStopping: vi.fn() };
    const second = { onEvent: vi.fn(), onStopping: vi.fn() };
    const before = vi.mocked(startPlayback).mock.calls.length;
    const view = renderHook((callbacks: typeof first) => useSessionCore({ ...fixed, ...callbacks }), { initialProps: first });
    view.rerender(second);
    expect(vi.mocked(startPlayback).mock.calls.length - before).toBe(1);
    expect(session.dispose).not.toHaveBeenCalled();
    const event = { type: "pace", pace: "detailed" } as SessionEvent;
    act(() => eventsOf(before)(event));
    expect(first.onEvent).not.toHaveBeenCalled();
    expect(second.onEvent).toHaveBeenCalledWith(event);
    view.unmount();
    expect(first.onStopping).not.toHaveBeenCalled();
    expect(second.onStopping).toHaveBeenCalledTimes(1);
  });

  it("gives the Resume point to write on leaving only while the core is ending the Session", () => {
    const { result } = mount();
    act(() => eventsOf(0)({ type: "resume-point", resume: { lesson: "l1", topic: "t4", finished: false } } as SessionEvent));
    session.emit(inLesson({ secondsLeft: 30 }));
    expect(result.current.resumeIfEnding()).toBeNull();
    session.emit(inLesson({ secondsLeft: 0 }));
    expect(result.current.resumeIfEnding()).toEqual({ lesson: "l1", topic: "t4", finished: false });
  });

  it("tells the screen it is stopping, and drops the Session, when it unmounts", () => {
    const { result, unmount, onStopping } = mount();
    const live = result.current.session;
    unmount();
    expect(onStopping).toHaveBeenCalledTimes(1);
    expect(live.current).toBeNull();
    expect(session.dispose).toHaveBeenCalledTimes(1);
  });
});
