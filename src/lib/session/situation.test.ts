import type { SessionSnapshot } from "@becan/player";
import { describe, expect, it } from "vitest";
import { situationOf, type SituationInput, type SituationRules } from "./situation";
import { checkpointView, inLesson, playback, snapshot } from "./snapshot.test-helper";

/* The bar's rules without React: every Session phase, then each input flag. The labels and handlers on top of these keys: `session-controls.test.tsx`. */

const INPUT: SituationInput = { askAvailable: true, recording: false, navigable: true, chatOpen: false, continueInChat: false };
const rules = (snap: SessionSnapshot, over: Partial<SituationInput> = {}) => situationOf(snap, { ...INPUT, ...over });
/** The buttons as `key:tone:action`, with `~` for a transient one */
const buttons = (r: SituationRules) => r.buttons.map((b) => `${b.transient ? "~" : ""}${b.key}:${b.tone}:${b.action}`);
const discussion = { turns: 1 } as never;
const choiceAwaiting = (over: Partial<SessionSnapshot> = {}) =>
  snapshot({ phase: "checkpoint", playback: playback({ phase: "checkpoint", checkpoint: checkpointView() }), ...over });
const numberAwaiting = () =>
  snapshot({
    phase: "checkpoint",
    playback: playback({ phase: "checkpoint", checkpoint: checkpointView({ type: "number", choices: [], field: { label: "الإيراد", unit: "دولار" } }) }),
  });

describe("situationOf: each Session phase", () => {
  it("idle: no buttons, Ask is the main one", () => {
    const r = rules(snapshot({ phase: "idle", playback: null }));
    expect(buttons(r)).toEqual([]);
    expect(r).toMatchObject({ live: true, askable: true, askPrimary: true, checkpoint: null, showPause: false, speaking: false });
  });

  it("greeting with no Resume point: Start is the main one", () => {
    const r = rules(snapshot());
    expect(buttons(r)).toEqual(["begin:main:start"]);
    expect(r.askPrimary).toBe(false);
  });

  it("greeting with a Resume point: Start over, then Continue as the main one", () => {
    expect(buttons(rules(snapshot({ resume: { lesson: "l1", topic: "t2", finished: false } })))).toEqual([
      "over:secondary:startOver",
      "continue:main:continue",
    ]);
  });

  it("greeting after a finished Chapter: Start over and Choose a lesson from the outline", () => {
    expect(buttons(rules(snapshot({ resume: { lesson: "l2", topic: "c", finished: true } })))).toEqual([
      "over:secondary:startOver",
      "choose:main:outline",
    ]);
  });

  it("intro and topic: nothing while the explanation plays, and pause while it can be paused", () => {
    for (const phase of ["intro", "topic"] as const) {
      const r = rules(inLesson({ phase, playback: playback({ playing: true, positionMs: 2_000 }) }));
      expect(buttons(r)).toEqual([]);
      expect(r).toMatchObject({ askPrimary: true, showPause: true, speaking: true, answerPrimary: true });
    }
  });

  it("checkpoint waiting on a choice: Skip, the question exposed, and Ask is the main one", () => {
    const r = rules(choiceAwaiting());
    expect(buttons(r)).toEqual(["skip:secondary:skip"]);
    expect(r.checkpoint).toMatchObject({ type: "choice", awaiting: true });
    expect(r).toMatchObject({ askPrimary: true, showPause: false });
  });

  it("checkpoint waiting on a number: Answer is the main one, so Ask is not", () => {
    const r = rules(numberAwaiting());
    expect(buttons(r)).toEqual(["skip:secondary:skip"]);
    expect(r).toMatchObject({ askPrimary: false, answerPrimary: true });
  });

  it("checkpoint that is answered: no question and no Skip", () => {
    const r = rules(snapshot({ phase: "checkpoint", playback: playback({ phase: "checkpoint", checkpoint: checkpointView({ awaiting: false }) }) }));
    expect(buttons(r)).toEqual([]);
    expect(r.checkpoint).toBeNull();
  });

  it("lesson-end: Next lesson, which continues", () => {
    expect(buttons(rules(snapshot({ phase: "lesson-end" })))).toEqual(["next:main:continue"]);
  });

  it("chapter-end: back to the course", () => {
    const r = rules(snapshot({ phase: "chapter-end" }));
    expect(buttons(r)).toEqual(["course:main:backToCourse"]);
    expect(r.askPrimary).toBe(false);
  });

  it("time-up: not live, nor askable", () => {
    expect(rules(inLesson({ phase: "time-up" }))).toMatchObject({ live: false, askable: false, askPrimary: false });
  });

  it("an ended session: not live, and no Choose a lesson since the core refuses every command", () => {
    const r = rules(snapshot({ ended: "time_up" as never, resume: { lesson: "l2", topic: "c", finished: true } }));
    expect(buttons(r)).toEqual(["over:main:startOver"]);
    expect(r).toMatchObject({ live: false, askable: false });
  });

  it("an open discussion over the topic, the intro and a checkpoint: Continue, transient and main, after Skip", () => {
    expect(buttons(rules(inLesson({ discussion })))).toEqual(["~go-on:main:continue"]);
    expect(buttons(rules(inLesson({ phase: "intro", discussion })))).toEqual(["~go-on:main:continue"]);
    expect(buttons(rules(choiceAwaiting({ discussion })))).toEqual(["skip:secondary:skip", "~go-on:main:continue"]);
    for (const phase of ["greeting", "lesson-end", "chapter-end"] as const) {
      expect(buttons(rules(snapshot({ phase, discussion }))).some((b) => b.includes("go-on"))).toBe(false);
    }
  });

  it("transient buttons come first: restart at a new Pace, then back to the place", () => {
    const snap = snapshot({
      resume: { lesson: "l1", topic: "t2", finished: false }, back: { lesson: "l1", topic: "a" }, topic: "a", pace: "revision", topicPace: "standard",
    });
    expect(buttons(rules(snap))).toEqual([
      "~restart:secondary:restartTopic",
      "~back:secondary:back",
      "over:secondary:startOver",
      "continue:main:continue",
    ]);
  });
});

describe("situationOf: each input flag", () => {
  it("askAvailable: without Ask nothing is askable", () => {
    expect(rules(inLesson(), { askAvailable: false })).toMatchObject({ askable: false, askPrimary: false });
    expect(rules(inLesson(), { askAvailable: true })).toMatchObject({ askable: true, askPrimary: true });
  });

  it("recording: every main tone drops to secondary, and neither Ask nor Answer is the main one", () => {
    expect(buttons(rules(snapshot(), { recording: true }))).toEqual(["begin:secondary:start"]);
    expect(buttons(rules(inLesson({ discussion }), { recording: true }))).toEqual(["~go-on:secondary:continue"]);
    expect(rules(inLesson(), { recording: true })).toMatchObject({ askPrimary: false, answerPrimary: false });
  });

  it("recording counts only where Ask is available", () => {
    const r = rules(snapshot(), { recording: true, askAvailable: false });
    expect(buttons(r)).toEqual(["begin:main:start"]);
    expect(r.answerPrimary).toBe(true);
  });

  it("navigable: a finished Chapter with no outline has Start over as its one main button", () => {
    expect(buttons(rules(snapshot({ resume: { lesson: "l2", topic: "c", finished: true } }), { navigable: false }))).toEqual(["over:main:startOver"]);
  });

  it("chatOpen: Ask is not the main one while the panel is open", () => {
    expect(rules(inLesson(), { chatOpen: true }).askPrimary).toBe(false);
  });

  it("continueInChat: the discussion's Continue is left to the chat panel, and Ask is still not the main one", () => {
    const r = rules(inLesson({ discussion }), { continueInChat: true });
    expect(buttons(r)).toEqual([]);
    expect(r.askPrimary).toBe(false);
  });
});

/* bcn-stage 0.11.0 tells the core when the platform stopped the audio (a call, another app, headphones) and when it is not advancing; the screen draws both from the snapshot alone */
describe("audio the student did not stop", () => {
  it("the platform's pause reads as the student's own: paused, with Play", () => {
    const paused = inLesson({ playback: playback({ playing: false, positionMs: 4_000 }) });
    expect(situationOf(paused, INPUT)).toMatchObject({ showPause: true, speaking: false });
  });

  it("a stall shows the loading state as any load does: the Becan face, not the Pause button", () => {
    const stalled = inLesson({ loading: true, playback: playback({ playing: true, loading: true, positionMs: 4_000 }) });
    expect(situationOf(stalled, INPUT)).toMatchObject({ showPause: false, speaking: true });
  });
});
