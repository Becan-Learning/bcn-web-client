// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionSnapshot } from "@becan/player";
import { createAskFlow, type AskFlow } from "./ask-flow";
import stream from "./fixtures/live_stream_ar.json";
import { createLiveRig, flush, type LiveRig } from "./live-rig.test-helper";
import { loadRoomContract, type RoomContract } from "./room-contract";
import { createTutorLink, type TutorLink } from "./tutor-link";
import type { RoomEvents, TutorRoom } from "./tutor-room";

/* The live answer is drawn (W5): what the worker recorded from a real answer room (`fixtures/live_stream_ar.json`, from bcn-tutor) is replayed
   through the whole path in the web: a fake room -> the real tutor link -> the real «اسأل» (Ask) frame (checks the contract) -> the real bcn-stage core
   on a real stage. The room is the only fake; what the core publishes is read from what reached the room. */

type Entry = { student?: "send"; text?: string; at_ms?: number; topic?: "tutor" | "stage"; message?: Record<string, unknown> };
const entries = stream.entries as Entry[];
const question = entries.find((e) => e.student === "send")!;
const timeline = entries.filter((e) => e.topic);

const ANSWER_IDS = ["a1-promise", "a1-price", "a1-airbus", "a1-maintenance"];

describe("a recorded Live answer, through the web client's room path", () => {
  let contract: RoomContract;
  beforeAll(async () => { contract = await loadRoomContract(); });

  let rig: LiveRig;
  let events: RoomEvents;
  let sent: { topic: string; message: Record<string, unknown> }[];
  let link: TutorLink;
  let flow: AskFlow;
  /** The agent's messages on the two topics as the room delivers them (decoded JSON) */
  const deliver = (entry: Entry, over: Record<string, unknown> = {}) => {
    const message = { ...entry.message, ...over };
    (entry.topic === "tutor" ? events.onTutor : events.onStage)(message);
  };
  const reports = () => sent.filter((m) => m.topic === "stage");
  const ids = () => rig.stage.digest().elements.map((e) => e.id);
  const answerIds = () => ids().filter((id) => id.startsWith("a1-"));
  /** The answer parts the stage is drawing now, in drawing order */
  const drawnTimes = (id: string) => rig.applied.filter((op) => op.includes(`"id":"${id}"`)).length;

  /** The student is in `alpha` with two sentences gone, and the core opens a discussion with the recorded film's question; returns the question number in the core */
  async function askTheRecordedQuestion() {
    await rig.session.greet();
    await rig.session.start();
    await rig.finish();           // the introduction
    rig.clock.advance(1200);      // the second sentence
    flow.focus();
    expect(flow.send(question.text!)).toBe(true);
    await vi.waitFor(() => expect(link.state().state).toBe("ready"));
    await flush();
    return rig.session.snapshot().discussion!.turns;
  }

  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    rig = await createLiveRig();
    sent = [];
    link = createTutorLink({
      dispatch: async () => ({ kind: "ok", token: "t", serverUrl: "wss://lk" }),
      connect: async (_join, roomEvents): Promise<TutorRoom> => {
        events = roomEvents;
        return {
          agentPresent: true,
          publish: async (topic, json) => { sent.push({ topic, message: JSON.parse(json) }); },
          unlockAudio: () => {},
          publishMic: async () => {},
          unpublishMic: async () => {},
          setSilenced: () => {},
          disconnect: () => {},
        };
      },
    });
    flow = createAskFlow({
      session: rig.session, link, contract, ack: { play: async () => {}, stop: () => {} }, lang: "ar",
      explainThis: { ar: "اشرح لي هذا الجزء.", en: "Explain this part to me." },
    });
  });
  afterEach(() => {
    flow.dispose();
    link.close();
    rig.session.dispose();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("draws each Op as it arrives, in the order sent, and publishes the layout report once, at the end of the answer", async () => {
    const turn = await askTheRecordedQuestion();
    const baseIds = ids();
    expect(baseIds).toEqual(expect.arrayContaining(["co-q", "co-def"]));

    const seen: string[][] = [];
    for (const entry of timeline) {
      deliver(entry, "turn" in entry.message! ? { turn } : {});
      seen.push(answerIds());
      /* No report before the end of the answer */
      if (entry.message!.type !== "answer_ended") expect(reports()).toHaveLength(0);
    }
    /* answer_started, then two operations together, then each operation on arrival (30.5 s and 60.3 s, then answer_ended) */
    expect(seen).toEqual([
      [],
      ["a1-promise"],
      ["a1-promise", "a1-price"],
      ["a1-promise", "a1-price", "a1-airbus"],
      ["a1-promise", "a1-price", "a1-airbus", "a1-maintenance"],
      ANSWER_IDS,
    ]);
    expect(rig.applied.map((op) => (JSON.parse(op) as { id: string }).id).filter((id) => id.startsWith("a1-"))).toEqual(ANSWER_IDS);
    /* What the answer drew does not erase the explanation beneath it */
    expect(ids()).toEqual(expect.arrayContaining(baseIds));

    expect(reports()).toHaveLength(1);
    expect(reports()[0]!.message).toMatchObject({ answer: "a1", layout: { moved: expect.any(Array), overlaps: expect.any(Array), crowded: expect.any(Number) } });
    expect(rig.events.filter((e) => e.type === "stage")).toHaveLength(1);
  });

  it("ignores a duplicate seq, mid-answer and after it", async () => {
    const turn = await askTheRecordedQuestion();
    const ops = timeline.filter((e) => e.topic === "stage");
    deliver(timeline[0]!, { turn });
    for (const op of ops.slice(0, 3)) deliver(op);
    deliver(ops[2]!);   // seq 2 again
    deliver(ops[0]!);   // seq 0 again
    expect(answerIds()).toEqual(["a1-promise", "a1-price", "a1-airbus"]);
    expect(rig.applied.filter((op) => op.includes("a1-"))).toHaveLength(3);
    deliver(ops[3]!);
    deliver(timeline.at(-1)!);
    deliver(ops[3]!);
    deliver(ops[1]!);
    expect(ANSWER_IDS.map(drawnTimes)).toEqual([1, 1, 1, 1]);
    expect(reports()).toHaveLength(1);
    /* a repeated answer_ended reports nothing more */
    deliver(timeline.at(-1)!);
    expect(reports()).toHaveLength(1);
  });

  it("draws Ops that reach the device before answer_started, and still reports once", async () => {
    const turn = await askTheRecordedQuestion();
    const ops = timeline.filter((e) => e.topic === "stage");
    deliver(ops[0]!);
    deliver(ops[1]!);
    expect(answerIds()).toEqual(["a1-promise", "a1-price"]);
    deliver(timeline[0]!, { turn });
    deliver(ops[2]!);
    deliver(ops[3]!);
    expect(answerIds()).toEqual(ANSWER_IDS);
    expect(reports()).toHaveLength(0);
    deliver(timeline.at(-1)!);
    expect(reports()).toHaveLength(1);
  });

  it("publishes one report for each answer of the Discussion", async () => {
    const turn = await askTheRecordedQuestion();
    const stageEntries = timeline.filter((e) => e.topic === "stage");
    const started = timeline[0]!;
    const ended = timeline.at(-1)!;
    deliver(started, { turn });
    for (const op of stageEntries) deliver(op);
    deliver(ended);
    expect(flow.send("وماذا عن الصيانة؟")).toBe(true);
    await flush();
    const turn2 = rig.session.snapshot().discussion!.turns;
    deliver(started, { turn: turn2, answer: "a2" });
    stageEntries.forEach((op, i) => deliver(op, { seq: 10 + i, answer: "a2", op: { ...(op.message!.op as object), id: `a2-${i}`, props: { ...(op.message!.op as { props: object }).props, box: [40, 40 + i * 120, 400] } } }));
    deliver(ended, { answer: "a2" });
    expect(reports().map((r) => r.message.answer)).toEqual(["a1", "a2"]);
  });

  it("rebuilds the Base content Scene and goes on from Continue", async () => {
    const turn = await askTheRecordedQuestion();
    const before = ids().filter((id) => !id.startsWith("a1-"));
    expect(before).toEqual(expect.arrayContaining(["co-q", "co-def"]));
    for (const entry of timeline) deliver(entry, "turn" in entry.message! ? { turn } : {});
    expect(answerIds()).toEqual(ANSWER_IDS);

    await rig.session.continue();
    expect(rig.session.snapshot().discussion).toBeNull();
    expect(answerIds()).toEqual([]);
    expect(ids()).toEqual(expect.arrayContaining(before));
    expect(rig.session.snapshot().playback?.playing).toBe(true);
    /* the Scene keeps playing: the rest of `alpha` arrives from its track */
    await rig.finish();
    expect(ids()).toContain("steps");
    expect(answerIds()).toEqual([]);
  });

  it("keeps a waiting Checkpoint waiting through a Discussion and its Continue", async () => {
    await rig.session.greet();
    await rig.session.start();
    await rig.finish();   // intro
    await rig.finish();   // alpha ends: its Checkpoint asks
    await rig.finish();   // and waits
    expect(rig.session.answerChoice("a")).toBe(true);
    await flush();
    await rig.finish();   // wrong/a
    await rig.finish();   // retry: waits again
    const waiting = (): SessionSnapshot["playback"] => rig.session.snapshot().playback;
    const before = { checkpoint: waiting()!.checkpoint, stage: rig.stage.digest() };
    expect(before.checkpoint).toMatchObject({ attempt: 2, awaiting: true, disabled: ["a"] });

    flow.focus();
    flow.send(question.text!);
    await vi.waitFor(() => expect(link.state().state).toBe("ready"));
    await flush();
    const turn = rig.session.snapshot().discussion!.turns;
    for (const entry of timeline) deliver(entry, "turn" in entry.message! ? { turn } : {});
    expect(answerIds()).toEqual(ANSWER_IDS);
    expect(rig.session.snapshot().phase).toBe("checkpoint");

    await rig.session.continue();
    expect(rig.session.snapshot().discussion).toBeNull();
    expect(rig.session.snapshot().phase).toBe("checkpoint");
    expect(waiting()!.checkpoint).toEqual(before.checkpoint);
    expect(rig.stage.digest()).toEqual(before.stage);
    expect(rig.session.answerChoice("a")).toBe(false);
    expect(rig.session.answerChoice("b")).toBe(true);
  });

  describe("the tutor gone mid-answer", () => {
    afterEach(() => vi.useRealTimers());
    const minutes = (n: number) => vi.setSystemTime(Date.now() + n * 60_000);

    it.each(["onAgentLeft", "onDisconnected"] as const)("%s: the turn ends as interrupted, and Session time stops counting the answer", async (event) => {
      /* Only the wall clock is faked: Session time reads `Date.now()` */
      vi.useFakeTimers({ toFake: ["Date"] });
      const turn = await askTheRecordedQuestion();
      deliver(timeline[0]!, { turn });
      deliver(timeline[1]!);
      expect(flow.state().turns.at(-1)).toMatchObject({ turn, state: "answering" });
      rig.session.takeCountedSeconds();
      minutes(1);
      /* The answer playing counts in full */
      expect(rig.session.takeCountedSeconds()).toBeGreaterThanOrEqual(59);

      events[event]();
      expect(flow.state().turns.at(-1)).toMatchObject({ turn, state: "answered", interrupted: true });
      /* What it drew stays; a late Op of it never draws, and no layout report goes out for it */
      deliver(timeline[2]!);
      expect(answerIds()).toEqual(["a1-promise"]);
      expect(reports()).toHaveLength(0);

      /* Twenty minutes later only the open Discussion's own five minutes from the last input have counted, not the twenty a playing answer would */
      minutes(20);
      expect(rig.session.takeCountedSeconds()).toBeLessThanOrEqual(4 * 60 + 1);
    });
  });

  it("does not draw an answer's late Ops once the Discussion has ended", async () => {
    const turn = await askTheRecordedQuestion();
    deliver(timeline[0]!, { turn });
    deliver(timeline[1]!);
    await rig.session.continue();
    expect(reports()).toHaveLength(1);
    deliver(timeline[2]!);
    deliver(timeline[3]!);
    expect(answerIds()).toEqual([]);
    expect(reports()).toHaveLength(1);
  });
});
