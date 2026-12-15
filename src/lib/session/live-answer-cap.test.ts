// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAskFlow, type AskFlow } from "./ask-flow";
import { createLiveRig, flush, type LiveRig } from "./live-rig.test-helper";
import { loadRoomContract, type RoomContract } from "./room-contract";
import { createTutorLink, type TutorLink } from "./tutor-link";
import type { RoomEvents, TutorRoom } from "./tutor-room";

/* The live-answer cap (W8) on the real core: the count from the session's opening and from every `answer_started`, the cap by count and by rejection,
   and what follows the cap: no new discussion and no question, and «كمّل» (Continue) works. The room alone is fake. */

describe("the Live answer cap, on the real core", () => {
  let contract: RoomContract;
  beforeAll(async () => { contract = await loadRoomContract(); });

  let rig: LiveRig;
  let events: RoomEvents;
  let sent: { topic: string; message: Record<string, unknown> }[];
  let link: TutorLink;
  let flow: AskFlow | null = null;

  async function setup(liveAnswers?: { cap: number | null; used: number }) {
    rig = await createLiveRig(liveAnswers);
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
    await rig.session.greet();
    await rig.session.start();
    await rig.finish();
  }

  const left = () => rig.session.snapshot().liveAnswersLeft;
  /** Asks and the reply arrives; returns the question number */
  async function ask(text = "سؤال") {
    expect(flow!.send(text)).toBe(true);
    await vi.waitFor(() => expect(link.state().state).toBe("ready"));
    await flush();
    return rig.session.snapshot().discussion!.turns;
  }
  const tutor = (message: Record<string, unknown>) => events.onTutor(message);

  beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => {
    flow?.dispose();
    flow = null;
    link.close();
    rig.session.dispose();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("starts from the count the Session opened with and follows each answer_started", async () => {
    await setup({ cap: 3, used: 1 });
    expect(left()).toBe(2);
    expect(flow!.state().blocked).toBeNull();

    const turn = await ask();
    /* the question carries the count the worker will claim against */
    expect(sent.find((m) => m.message.type === "send")?.message).toMatchObject({ left: 2 });
    tutor({ type: "answer_started", turn, answer: "a1", left: 1 });
    expect(left()).toBe(1);
    expect(flow!.state().blocked).toBeNull();
  });

  it("is capped when an answer_started reports none left: no new Discussion, no question, no spoken question", async () => {
    await setup({ cap: 1, used: 0 });
    const turn = await ask();
    tutor({ type: "answer_started", turn, answer: "a1", left: 0 });
    expect(left()).toBe(0);
    expect(flow!.state().blocked).toBe("live_answers_used_up");

    const before = sent.length;
    const askCalls = vi.spyOn(rig.session, "ask");
    const openCalls = vi.spyOn(rig.session, "open");
    expect(flow!.send("another")).toBe(false);
    flow!.focus();
    flow!.listen();
    expect(askCalls).not.toHaveBeenCalled();
    expect(openCalls).not.toHaveBeenCalled();
    expect(flow!.state().voice).toEqual({ phase: "idle" });
    expect(sent).toHaveLength(before);
  });

  it("is capped at the Session's opening when none were left, and a refusal caps it whatever the count said", async () => {
    await setup({ cap: 2, used: 2 });
    expect(left()).toBe(0);
    expect(flow!.state().blocked).toBe("live_answers_used_up");
    flow!.dispose();
    link.close();
    rig.session.dispose();

    await setup({ cap: 5, used: 0 });
    expect(flow!.state().blocked).toBeNull();
    const turn = await ask();
    tutor({ type: "refused", turn, reason: "live_answers_used_up" });
    expect(left()).toBe(0);
    expect(flow!.state().blocked).toBe("live_answers_used_up");
    expect(flow!.state().turns[0]).toMatchObject({ state: "refused", refusal: "live_answers_used_up" });
  });

  it("never blocks and has no count with no cap", async () => {
    await setup({ cap: null, used: 7 });
    expect(left()).toBeNull();
    const turn = await ask();
    tutor({ type: "answer_started", turn, answer: "a1", left: null });
    expect(left()).toBeNull();
    expect(flow!.state().blocked).toBeNull();
    expect(flow!.send("again")).toBe(true);
  });

  it("lets Continue end the open Discussion at the cap and keeps the cap after it", async () => {
    await setup({ cap: 1, used: 0 });
    const turn = await ask();
    tutor({ type: "answer_started", turn, answer: "a1", left: 0 });
    tutor({ type: "answer_ended", answer: "a1", text: "الجواب", interrupted: false });
    expect(rig.session.snapshot().discussion).not.toBeNull();

    await rig.session.continue();
    expect(rig.session.snapshot().discussion).toBeNull();
    expect(rig.session.snapshot().ended).toBeNull();
    expect(flow!.state().turns).toEqual([]);
    expect(flow!.state().blocked).toBe("live_answers_used_up");
  });

  it("blocks asking after a grant_spent or session_closed refusal without ending the Session itself", async () => {
    for (const reason of ["grant_spent", "session_closed"] as const) {
      await setup({ cap: 5, used: 0 });
      const turn = await ask();
      tutor({ type: "refused", turn, reason });
      expect(flow!.state().blocked).toBe(reason);
      /* W3's ended state comes from the heartbeat, not from here */
      expect(rig.session.snapshot().ended).toBeNull();
      expect(left()).toBe(5);
      flow!.dispose();
      flow = null;
      link.close();
      rig.session.dispose();
    }
  });
});
