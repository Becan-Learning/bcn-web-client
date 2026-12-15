// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionSnapshot } from "@becan/player";
import { createAskFlow, type AskFlow } from "./ask-flow";
import { createLiveRig, flush, type LiveRig } from "./live-rig.test-helper";
import { loadRoomContract, type RoomContract } from "./room-contract";
import { createTutorLink, type TutorLink } from "./tutor-link";
import type { RoomEvents, TutorRoom } from "./tutor-room";

/* Commands from the front door (W7) at every moment: a `control` message arrives from a fake room -> the real tutor link -> the real «اسأل» (Ask) frame
   (checks the contract) -> the real bcn-stage core on a real stage. The room is the only fake. The table is in
   `bcn-stage/CLAUDE.md` "Controls"; voice and typing make no difference to the web: both are a `control` arriving on the `tutor` topic
   (the device reaches the room by intent, and here it is connected with `ensure()` as focusing or sending does). */

type Moment = "greeting" | "topic" | "checkpoint" | "discussion" | "lessonEnd" | "chapterEnd";
const MOMENTS: Moment[] = ["greeting", "topic", "checkpoint", "discussion", "lessonEnd", "chapterEnd"];

describe("the front door's controls, through the web client's room path", () => {
  let contract: RoomContract;
  beforeAll(async () => { contract = await loadRoomContract(); });

  let rig: LiveRig;
  let events: RoomEvents;
  let sent: { topic: string; message: Record<string, unknown> }[];
  let link: TutorLink;
  let flow: AskFlow;
  let turn = 100;

  const snap = (): SessionSnapshot => rig.session.snapshot();
  const send = async (message: Record<string, unknown>) => {
    events.onTutor({ type: "control", turn: ++turn, via: "front_door", ...message });
    await flush();
    await flush();
  };
  const clips = () => rig.clock.loaded.filter((url) => url.includes("voices/"));
  const lastClip = () => clips().at(-1) ?? "";

  async function setup(moment: Moment, liveAnswers?: { cap: number | null; used: number }) {
    rig = await createLiveRig(liveAnswers, moment === "chapterEnd" ? ["lesson-one"] : ["lesson-one", "lesson-two"]);
    sent = [];
    link = createTutorLink({
      dispatch: async () => ({ kind: "ok", token: "t", serverUrl: "wss://lk" }),
      connect: async (_join, roomEvents): Promise<TutorRoom> => {
        events = roomEvents;
        return {
          agentPresent: true,
          publish: async (topic, json) => { sent.push({ topic, message: JSON.parse(json) }); },
          unlockAudio: () => {}, publishMic: async () => {}, unpublishMic: async () => {}, setSilenced: () => {}, disconnect: () => {},
        };
      },
    });
    flow = createAskFlow({
      session: rig.session, link, contract, ack: { play: async () => {}, stop: () => {} }, lang: "ar",
      explainThis: { ar: "اشرح لي هذا الجزء.", en: "Explain this part to me." },
    });
    const s = rig.session;
    await s.greet();
    if (moment !== "greeting") {
      await s.start();
      await rig.finish();                  // the introduction
      rig.clock.advance(1200);             // in `alpha` at its second sentence
    }
    if (moment === "checkpoint") { await rig.finish(); await rig.finish(); }
    if (moment === "lessonEnd" || moment === "chapterEnd") {
      await rig.finish(); await rig.finish();
      await s.skip(); await flush();       // `beta`
      await rig.finish(); await rig.finish();
    }
    if (moment === "discussion") {
      flow.focus();
      expect(flow.send("سؤالي")).toBe(true);
    }
    await link.ensure();
    await flush();
  }

  beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); turn = 100; });
  afterEach(() => {
    flow.dispose();
    link.close();
    rig.session.dispose();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("starts each moment where the table says it is", async () => {
    const where: Record<Moment, [string, string | null]> = {
      greeting: ["greeting", null], topic: ["topic", "alpha"], checkpoint: ["checkpoint", "alpha"],
      discussion: ["topic", "alpha"], lessonEnd: ["lesson-end", null], chapterEnd: ["chapter-end", null],
    };
    for (const moment of MOMENTS) {
      await setup(moment);
      expect([snap().phase, snap().topic], moment).toEqual(where[moment]);
      expect(snap().discussion !== null, moment).toBe(moment === "discussion");
      expect(snap().playback?.checkpoint?.awaiting === true, moment).toBe(moment === "checkpoint");
      flow.dispose(); link.close(); rig.session.dispose();
    }
  });

  describe.each(MOMENTS)("at the %s", (moment) => {
    beforeEach(() => setup(moment));

    it("jump goes to the target Topic: Back is offered only when something was interrupted, and a Discussion ends", async () => {
      await send({ action: "jump", target: { lesson: "lesson-one", topic: "beta" } });
      expect([snap().phase, snap().lesson, snap().topic]).toEqual(["topic", "lesson-one", "beta"]);
      expect(snap().discussion).toBeNull();
      /* The exceptions: the greeting and the ends of the lesson and the Chapter have nothing that is interrupted, and from the current comprehension question the next topic is a skip (the «تخطَّ» (Skip) button) */
      const interrupted = moment === "topic" || moment === "discussion";
      expect(snap().back, moment).toEqual(interrupted ? { lesson: "lesson-one", topic: "alpha" } : null);
    });

    it("repeat_topic replays the Topic in progress from its start, and does nothing at the Greeting", async () => {
      await send({ action: "repeat_topic" });
      expect(snap().discussion).toBeNull();
      if (moment === "greeting") {
        expect(snap().phase).toBe("greeting");
        expect(snap().back).toBeNull();
        return;
      }
      /* The end of the lesson or the Chapter: its last topic (`beta`) has no «ارجع» (Go back) */
      const last = moment === "lessonEnd" || moment === "chapterEnd";
      expect([snap().phase, snap().topic]).toEqual(["topic", last ? "beta" : "alpha"]);
      expect(snap().playback?.positionMs).toBe(0);
      expect(snap().back === null, moment).toBe(last);
    });

    it("resume goes on from where the moment waits", async () => {
      await send({ action: "resume" });
      const s = snap();
      expect(s.discussion).toBeNull();
      switch (moment) {
        case "greeting": expect(s.phase).toBe("intro"); break;
        case "topic": case "discussion": expect([s.phase, s.topic, s.playback?.playing]).toEqual(["topic", "alpha", true]); break;
        case "checkpoint": expect([s.phase, s.playback?.checkpoint?.awaiting]).toEqual(["checkpoint", true]); break;
        case "lessonEnd": expect([s.phase, s.lesson]).toEqual(["intro", "lesson-two"]); break;
        case "chapterEnd": expect(s.phase).toBe("chapter-end"); break;
      }
    });

    it("pause holds the audio only where Base content is playing, and a Discussion stays as it was", async () => {
      const before = snap();
      await send({ action: "pause" });
      expect(snap().phase).toBe(before.phase);
      expect(snap().discussion !== null).toBe(moment === "discussion");
      expect(rig.clock.playing).toBe(false);
    });

    it("set_pace changes the Pace from the next Topic, plays its confirmation, and writes it through the core's event", async () => {
      await send({ action: "set_pace", pace: "revision" });
      expect(snap().pace).toBe("revision");
      expect(lastClip()).toContain("pace-revision");
      expect(rig.events).toContainEqual({ type: "pace", pace: "revision" });
      /* The current topic stays at its Pace: this is what shows «أعد هذا الموضوع بالوتيرة الجديدة» (Repeat this topic at the new Pace) */
      if (snap().topic) expect(snap().topicPace).toBe("standard");
      expect(snap().discussion !== null).toBe(moment === "discussion");
    });

    it("set_pace to the Pace the Session already has plays that Pace's confirmation; only the worker's `edge` makes it the 'already' clip", async () => {
      await send({ action: "set_pace", pace: "standard" });
      expect(lastClip()).toContain("pace-standard");
      await send({ action: "set_pace", pace: "detailed" });
      await send({ action: "set_pace", pace: "detailed" });
      expect(lastClip()).toContain("pace-detailed");
      await send({ action: "set_pace", pace: "detailed", edge: "most" });
      expect(lastClip()).toContain("pace-most");
      expect(snap().pace).toBe("detailed");
      await send({ action: "set_pace", pace: "revision", edge: "least" });
      expect(lastClip()).toContain("pace-least");
      expect(snap().pace).toBe("detailed");
    });

    it("end_session only asks the app to confirm: the Session does not end itself or move", async () => {
      const before = snap();
      await send({ action: "end_session" });
      expect(rig.events.filter((e) => e.type === "confirm-end")).toHaveLength(1);
      expect(snap().ended).toBeNull();
      expect([snap().phase, snap().lesson, snap().topic]).toEqual([before.phase, before.lesson, before.topic]);
      expect(rig.events.some((e) => e.type === "end")).toBe(false);
    });

    it.each([["speed", "unsupported-speed"], ["language", "unsupported-language"], ["volume", "unsupported-other"]])(
      "unsupported %s plays %s and changes nothing else",
      async (what, clip) => {
        const before = snap();
        await send({ action: "unsupported", what });
        expect(lastClip()).toContain(clip);
        expect([snap().phase, snap().lesson, snap().topic, snap().pace]).toEqual([before.phase, before.lesson, before.topic, before.pace]);
        expect(snap().discussion !== null).toBe(moment === "discussion");
      },
    );

    it("the same controls arrive from the strong agent's tool (via: tool) and run the same", async () => {
      await send({ action: "set_pace", pace: "detailed", via: "tool" });
      expect(snap().pace).toBe("detailed");
    });
  });

  describe("typed in a Discussion", () => {
    let flowWithTimer: AskFlow;
    beforeEach(async () => {
      await setup("topic");
      flow.dispose();
      flowWithTimer = createAskFlow({
        session: rig.session, link, contract, ack: { play: async () => {}, stop: () => {} }, lang: "ar",
        explainThis: { ar: "x", en: "y" }, replyTimeoutMs: 150,
      });
      flow = flowWithTimer;
    });

    async function ask(text: string) {
      flow.focus();
      expect(flow.send(text)).toBe(true);
      await vi.waitFor(() => expect(sent.some((m) => m.topic === "ask" && m.message.type === "send")).toBe(true));
      return rig.session.snapshot().discussion!.turns;
    }
    const turnOf = () => flow.state().turns.at(-1)!;

    it("answers the question with a line about what was done, and the reply timeout no longer fails it", async () => {
      const n = await ask("خلّ الشرح أبسط");
      expect(turnOf().state).toBe("waiting");
      events.onTutor({ type: "control", turn: n, via: "front_door", action: "set_pace", pace: "revision" });
      await flush();
      expect(turnOf()).toMatchObject({ state: "handled", control: { action: "set_pace", pace: "revision", unchanged: false } });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(turnOf().state).toBe("handled");
      expect(snap().pace).toBe("revision");
      expect(snap().discussion).not.toBeNull();
    });

    it("reads from the core whether the Pace changed: asking for the Pace the Session already has says so", async () => {
      const n = await ask("فصّل أكثر");
      events.onTutor({ type: "control", turn: n, via: "front_door", action: "set_pace", pace: "detailed" });
      await flush();
      await ask("فصّل أكثر");
      events.onTutor({ type: "control", turn: turnOf().turn, via: "front_door", action: "set_pace", pace: "detailed" });
      await flush();
      expect(turnOf().control).toEqual({ action: "set_pace", pace: "detailed", unchanged: true });
    });

    it("keeps the Discussion's chat for pause and unsupported, and ends it with the move for jump, repeat and resume", async () => {
      let n = await ask("وقّف");
      events.onTutor({ type: "control", turn: n, via: "front_door", action: "pause" });
      await flush();
      expect(turnOf()).toMatchObject({ state: "handled", control: { action: "pause" } });
      expect(snap().discussion).not.toBeNull();

      n = await ask("غيّر السرعة");
      events.onTutor({ type: "control", turn: n, via: "front_door", action: "unsupported", what: "speed" });
      await flush();
      expect(turnOf()).toMatchObject({ state: "handled", control: { action: "unsupported", what: "speed" } });

      n = await ask("ارجع للبداية");
      events.onTutor({ type: "control", turn: n, via: "front_door", action: "repeat_topic" });
      await flush();
      await flush();
      expect(snap().discussion).toBeNull();
      expect(flow.state().turns).toEqual([]);
    });

    it("asks to confirm the end for end_session and leaves the Discussion open", async () => {
      const n = await ask("خلّصنا");
      events.onTutor({ type: "control", turn: n, via: "front_door", action: "end_session" });
      await flush();
      expect(turnOf()).toMatchObject({ state: "handled", control: { action: "end_session" } });
      expect(rig.events.some((e) => e.type === "confirm-end")).toBe(true);
      expect(snap().discussion).not.toBeNull();
      expect(snap().ended).toBeNull();
    });
  });

  describe("at the Live answer cap", () => {
    it("still carries out every control: they never spend an answer, and the cap stays", async () => {
      await setup("topic", { cap: 3, used: 3 });
      expect(snap().liveAnswersLeft).toBe(0);
      await send({ action: "set_pace", pace: "revision" });
      expect(snap().pace).toBe("revision");
      await send({ action: "jump", target: { lesson: "lesson-one", topic: "beta" } });
      expect(snap().topic).toBe("beta");
      await send({ action: "end_session" });
      expect(rig.events.some((e) => e.type === "confirm-end")).toBe(true);
      expect(snap().liveAnswersLeft).toBe(0);
    });
  });

  describe("Back to where you were and the Restart button follow the core", () => {
    it("offers Back for 10 s after a front-door Jump, not a moment longer", async () => {
      await setup("topic");
      vi.useFakeTimers();
      try {
        events.onTutor({ type: "control", turn: 1, via: "front_door", action: "jump", target: { lesson: "lesson-one", topic: "beta" } });
        await vi.advanceTimersByTimeAsync(100);
        expect(snap().back).not.toBeNull();
        await vi.advanceTimersByTimeAsync(9_000);
        expect(snap().back).not.toBeNull();
        await vi.advanceTimersByTimeAsync(1_000);
        expect(snap().back).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("a Pace change from a control offers Restart; restarting the Topic withdraws it", async () => {
      await setup("topic");
      expect(snap().topicPace).toBe(snap().pace);
      await send({ action: "set_pace", pace: "revision" });
      expect(snap().topicPace).not.toBe(snap().pace);
      await rig.session.restartTopic();
      await flush();
      expect(snap().topicPace).toBe("revision");
    });
  });
});
