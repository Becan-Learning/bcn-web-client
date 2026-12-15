import type { SessionSnapshot } from "@becan/player";
import { describe, expect, it, vi } from "vitest";
import {
  clipProgress,
  createProgressFeed,
  isPausable,
  isNavigable,
  isOver,
  isSpeaking,
  offersContinue,
  phaseOf,
  placeKey,
  tourReady,
  sameScreen,
} from "./screen-snapshot";
import { checkpointView, inLesson, playback, snapshot } from "./snapshot.test-helper";

describe("isSpeaking", () => {
  it("is false with no playback, and for a clip that is not playing", () => {
    expect(isSpeaking(snapshot({ playback: null }))).toBe(false);
    expect(isSpeaking(snapshot({ playback: playback({ playing: false }) }))).toBe(false);
  });

  it("is true while the explanation is playing", () => {
    expect(isSpeaking(snapshot({ playback: playback({ playing: true }) }))).toBe(true);
  });

  it("is true while a generic clip is heard over a held explanation, though that explanation is not playing", () => {
    expect(isSpeaking(snapshot({ playback: playback({ playing: false, generic: "pace-revision" }) }))).toBe(true);
  });
});

describe("isPausable", () => {
  it("is false with no playback or no clip", () => {
    expect(isPausable(snapshot({ playback: null }))).toBe(false);
    expect(isPausable(snapshot({ playback: playback({ clip: null }) }))).toBe(false);
  });

  it("is true while playing, and for a clip paused part way", () => {
    expect(isPausable(snapshot({ playback: playback({ playing: true, positionMs: 2000 }) }))).toBe(true);
    expect(isPausable(snapshot({ playback: playback({ playing: false, positionMs: 2000 }) }))).toBe(true);
  });

  it("is false once a clip has ended and the button is awaited, even a hair before the end", () => {
    expect(isPausable(snapshot({ playback: playback({ playing: false, positionMs: 10_000 }) }))).toBe(false);
    expect(isPausable(snapshot({ playback: playback({ playing: false, positionMs: 9_960 }) }))).toBe(false);
    expect(isPausable(snapshot({ playback: playback({ playing: false, positionMs: 9_900 }) }))).toBe(true);
  });

  it("is false while loading and while a Checkpoint waits", () => {
    expect(isPausable(snapshot({ loading: true, playback: playback({ playing: true }) }))).toBe(false);
    const waiting = playback({ playing: true, checkpoint: checkpointView() });
    expect(isPausable(snapshot({ playback: waiting }))).toBe(false);
  });

  it("is true for a generic clip even when the held explanation had run to its end, but not while a Checkpoint waits", () => {
    expect(isPausable(snapshot({ playback: playback({ playing: false, positionMs: 10_000, generic: "pace-revision" }) }))).toBe(true);
    expect(isPausable(snapshot({ playback: playback({ generic: "pace-revision", checkpoint: checkpointView() }) }))).toBe(false);
  });
});

describe("offersContinue", () => {
  const discussion = { turns: 1 } as never;

  it("is true with an open discussion in the topic, the intro and the Checkpoint", () => {
    for (const phase of ["topic", "intro", "checkpoint"] as const) {
      expect(offersContinue(snapshot({ phase, discussion }))).toBe(true);
    }
  });

  it("is false without a discussion, and in the phases whose own button ends it", () => {
    expect(offersContinue(snapshot({ phase: "topic", discussion: null }))).toBe(false);
    for (const phase of ["greeting", "lesson-end", "chapter-end", "time-up"] as const) {
      expect(offersContinue(snapshot({ phase, discussion }))).toBe(false);
    }
  });
});

describe("clipProgress", () => {
  it("is where the clip has got to, from 0 to 1", () => {
    expect(clipProgress(snapshot({ playback: playback({ positionMs: 2_500, durationMs: 10_000 }) }))).toBe(0.25);
  });

  it("is clamped to the clip", () => {
    expect(clipProgress(snapshot({ playback: playback({ positionMs: -5, durationMs: 10_000 }) }))).toBe(0);
    expect(clipProgress(snapshot({ playback: playback({ positionMs: 12_000, durationMs: 10_000 }) }))).toBe(1);
  });

  it("is null with no clip, no playback or a clip with no length", () => {
    expect(clipProgress(snapshot({ playback: null }))).toBeNull();
    expect(clipProgress(snapshot({ playback: playback({ clip: null }) }))).toBeNull();
    expect(clipProgress(snapshot({ playback: playback({ durationMs: 0 }) }))).toBeNull();
  });
});

describe("sameScreen", () => {
  const playing = (over = {}) => inLesson({ playback: playback({ playing: true, positionMs: 2_000, ...over }) });

  it("is the same screen when only the playback position moved", () => {
    expect(sameScreen(playing({ positionMs: 2_000 }), playing({ positionMs: 2_400 }))).toBe(true);
  });

  it("is the same screen when only the count of applied ops moved", () => {
    expect(sameScreen(playing({ applied: 3 }), playing({ applied: 4 }))).toBe(true);
  });

  it("is the same screen for equal content in objects the core rebuilds on every snapshot", () => {
    const sentence = () => ({ index: 0, text: "جملة" }) as never;
    const numberCheckpoint = () => checkpointView({ type: "number", choices: [], field: { label: "x", unit: "" }, disabled: ["a"], typed: ["1"] });
    expect(sameScreen(playing({ sentence: sentence(), checkpoint: numberCheckpoint() }), playing({ sentence: sentence(), checkpoint: numberCheckpoint() }))).toBe(true);
    expect(sameScreen(inLesson({ back: { lesson: "l1", topic: "a" } }), inLesson({ back: { lesson: "l1", topic: "a" } }))).toBe(true);
  });

  /* The core rebuilds `checkpoint.choices` as fresh `{key, text}` objects on every snapshot (`askedIn` in @becan/player), so the
     comparison must reach their fields: otherwise the whole screen re-renders on every frame while a choice Checkpoint shows. */
  it("is the same screen for a choice Checkpoint rebuilt with equal content on every snapshot", () => {
    expect(sameScreen(playing({ checkpoint: checkpointView() }), playing({ checkpoint: checkpointView() }))).toBe(true);
  });

  it("is a different screen when playing flips", () => {
    expect(sameScreen(playing({ playing: true }), playing({ playing: false }))).toBe(false);
  });

  it("is a different screen when the position reaches the end of the clip, but not on the way", () => {
    expect(sameScreen(playing({ positionMs: 9_000 }), playing({ positionMs: 9_900 }))).toBe(true);
    expect(sameScreen(playing({ positionMs: 9_900 }), playing({ positionMs: 9_960 }))).toBe(false);
  });

  it("is a different screen when the sentence changes", () => {
    const a = playing({ sentence: { text: "الأولى", start: 0, end: 1 } as never });
    const b = playing({ sentence: { text: "الثانية", start: 1, end: 2 } as never });
    expect(sameScreen(a, b)).toBe(false);
  });

  it("is a different screen when the Checkpoint's state changes", () => {
    const a = playing({ checkpoint: checkpointView({ disabled: [] }) });
    expect(sameScreen(a, playing({ checkpoint: checkpointView({ disabled: ["a"] }) }))).toBe(false);
    expect(sameScreen(a, playing({ checkpoint: checkpointView({ attempt: 2 }) }))).toBe(false);
    expect(sameScreen(a, playing({ checkpoint: null }))).toBe(false);
  });

  it("is a different screen when a generic clip starts or the clip errors", () => {
    expect(sameScreen(playing(), playing({ generic: "pace-revision" }))).toBe(false);
    expect(sameScreen(playing(), playing({ clipError: { clip: "x", message: "m" } as never }))).toBe(false);
  });

  it.each([
    ["phase", { phase: "lesson-end" as const }],
    ["topic", { topic: "b" }],
    ["lesson", { lesson: "l2" }],
    ["pace", { pace: "revision" as const }],
    ["topicPace", { topicPace: "revision" as const }],
    ["back", { back: { lesson: "l1", topic: "b" } }],
    ["discussion", { discussion: { turns: 1 } as never }],
    ["chip", { chip: { text: "x" } as never }],
    ["liveAnswersLeft", { liveAnswersLeft: 2 }],
    ["secondsLeft", { secondsLeft: 60 }],
    ["error", { error: "audio failed" }],
    ["loading", { loading: true }],
    ["ended", { ended: "time_up" as never }],
    ["slide", { slide: { file: "deck.pdf", page: 2 } }],
    ["resume", { resume: { lesson: "l1", topic: "a", finished: false } }],
  ])("is a different screen when %s changes", (_name, over) => {
    expect(sameScreen(inLesson(), inLesson(over as never))).toBe(false);
  });

  it("is a different screen when playback appears or goes away", () => {
    expect(sameScreen(inLesson({ playback: null }), playing())).toBe(false);
    expect(sameScreen(playing(), inLesson({ playback: null }))).toBe(false);
  });

  it("treats identical references as the same screen", () => {
    const snap = playing();
    expect(sameScreen(snap, snap)).toBe(true);
  });
});

describe("createProgressFeed", () => {
  it("starts empty and reads back what was set", () => {
    const feed = createProgressFeed();
    expect(feed.get()).toBeNull();
    feed.set(0.4);
    expect(feed.get()).toBe(0.4);
    feed.set(null);
    expect(feed.get()).toBeNull();
  });

  it("tells every listener on a change, and none for the same value again", () => {
    const feed = createProgressFeed();
    const a = vi.fn();
    const b = vi.fn();
    feed.subscribe(a);
    feed.subscribe(b);
    feed.set(0.1);
    feed.set(0.1);
    expect(a).toHaveBeenCalledOnce();
    expect(b).toHaveBeenCalledOnce();
    feed.set(0.2);
    expect(a).toHaveBeenCalledTimes(2);
  });

  it("stops telling a listener once it unsubscribes", () => {
    const feed = createProgressFeed();
    const listener = vi.fn();
    const off = feed.subscribe(listener);
    off();
    feed.set(0.5);
    expect(listener).not.toHaveBeenCalled();
  });

  it("reads the new value inside the listener", () => {
    const feed = createProgressFeed();
    let seen: number | null = -1;
    feed.subscribe(() => { seen = feed.get(); });
    feed.set(0.7);
    expect(seen).toBe(0.7);
  });
});

describe("phaseOf: the explanation's state for the bar and the buttons", () => {
  const speaking = playback({ playing: true, positionMs: 2_000 });
  it.each([
    ["connecting", null],
    ["cut", inLesson({ error: "audio failed", playback: speaking })],
    ["connecting", inLesson({ loading: true, playback: speaking })],
    ["question", snapshot({ phase: "checkpoint", playback: playback({ phase: "checkpoint", checkpoint: checkpointView() }) })],
    ["live", inLesson({ playback: speaking })],
    ["live", inLesson({ playback: playback({ playing: false, generic: { id: "g" } as never, positionMs: 2_000 }) })],
    ["paused", inLesson({ playback: playback({ playing: false, positionMs: 2_000 }) })],
    ["idle", inLesson({ playback: playback({ playing: false, positionMs: 10_000 }) })],
    ["idle", snapshot({ playback: null })],
  ] as const)("is %s for %#", (phase, snap) => {
    expect(phaseOf(snap as SessionSnapshot | null)).toBe(phase);
  });

  it("says cut before connecting, and connecting before a question", () => {
    expect(phaseOf(inLesson({ error: "x", loading: true }))).toBe("cut");
    expect(phaseOf(inLesson({ loading: true, playback: playback({ phase: "checkpoint", checkpoint: checkpointView() }) }))).toBe("connecting");
  });
});

describe("isOver and isNavigable", () => {
  it("is over once the Session ended or its time is up, and not before the first snapshot", () => {
    expect(isOver(null)).toBe(false);
    expect(isOver(inLesson())).toBe(false);
    expect(isOver(inLesson({ ended: "time_up" }))).toBe(true);
    expect(isOver(snapshot({ phase: "time-up" }))).toBe(true);
  });

  it("navigates only with a snapshot, no cut and a Session still going", () => {
    expect(isNavigable(null)).toBe(false);
    expect(isNavigable(inLesson())).toBe(true);
    expect(isNavigable(inLesson({ error: "audio failed" }))).toBe(false);
    expect(isNavigable(inLesson({ ended: "idle" }))).toBe(false);
    expect(isNavigable(snapshot({ phase: "time-up" }))).toBe(false);
  });
});

describe("tourReady: when the bar with Ask first shows", () => {
  it("waits for Ask and a first snapshot that is not loading, cut or over", () => {
    expect(tourReady(inLesson(), true)).toBe(true);
    expect(tourReady(inLesson(), false)).toBe(false);
    expect(tourReady(null, true)).toBe(false);
    expect(tourReady(inLesson({ loading: true }), true)).toBe(false);
    expect(tourReady(inLesson({ error: "x" }), true)).toBe(false);
    expect(tourReady(inLesson({ ended: "closed" }), true)).toBe(false);
    expect(tourReady(snapshot({ phase: "time-up" }), true)).toBe(false);
  });
});

describe("placeKey", () => {
  it("is the Lesson and the Topic in one key, the same for the same place and different for another", () => {
    expect(placeKey("l1", "a")).toBe(placeKey("l1", "a"));
    expect(placeKey("l1", "a")).not.toBe(placeKey("l1", "b"));
    expect(placeKey("l1", null)).not.toBe(placeKey("l1", "a"));
  });
});

/* bcn-stage 0.11.0: a pause the platform made, a stall and a stall past its deadline, as the top bar and the buttons read them */
describe("phaseOf for audio the student did not stop", () => {
  it("is paused after the platform's pause, loading during a stall, and cut once the stall fails", () => {
    expect(phaseOf(inLesson({ playback: playback({ playing: false, positionMs: 4_000 }) }))).toBe("paused");
    expect(phaseOf(inLesson({ loading: true, playback: playback({ playing: true, loading: true, positionMs: 4_000 }) }))).toBe("connecting");
    expect(phaseOf(inLesson({ error: "audio load timed out after 30000 ms: …", playback: playback({ playing: false, positionMs: 4_000 }) }))).toBe("cut");
  });
});
