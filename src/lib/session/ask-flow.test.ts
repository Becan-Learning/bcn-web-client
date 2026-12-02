import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session, SessionEvent, SessionSnapshot } from "@becan/player";
import type { AskSend, Chip } from "@becan/stage";
import { createAskFlow, type AskFlow } from "./ask-flow";
import { loadRoomContract, type RoomContract } from "./room-contract";
import { TutorLinkError, type TutorLink } from "./tutor-link";

const chip: Chip = { id: "cp/choice-b", chain: ["cp", "cp/choice-b"], meaning: "choice", text: "Accrual basis" };

const sendMessage = (turn: number, text: string | undefined, withChip: Chip | null): AskSend => ({
  type: "send", turn, ...(text ? { text } : {}),
  moment: "base",
  position: { lesson: "l1", release: "r1", topic: "t1", pace: "standard", sentence: 2 },
  base: { elements: [], free: [[34, 26, 932, 508]], said: [] },
  history: { earlier: [], current: [] },
  left: 4,
  ...(withChip ? { chip: withChip } : {}),
});

const snapshot = (over: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  phase: "topic", lesson: "l1", manifest: null, topic: "t1", pace: "standard", topicPace: "standard", resume: null, next: null, back: null,
  loading: false, playback: null, error: null, discussion: null, chip: null, liveAnswersLeft: null, secondsLeft: null, ended: null, ...over,
});

/** نواة مزيّفة بما يحتاجه الإطار: تحفظ المستمعين وترقّم الأسئلة وتفتح النقاش عند السؤال */
function fakeSession() {
  let current = snapshot();
  let turn = 0;
  const subscribers = new Set<(s: SessionSnapshot) => void>();
  const eventListeners = new Set<(e: SessionEvent) => void>();
  const set = (s: SessionSnapshot) => { current = s; for (const l of [...subscribers]) l(s); };
  const session = {
    ask: vi.fn(() => { set({ ...current, discussion: current.discussion ?? { opened: "base", turns: 0 } }); return true; }),
    send: vi.fn((text?: string) => {
      turn += 1;
      set({ ...current, discussion: { opened: "base", turns: turn }, chip: null });
      return sendMessage(turn, text, session.sentChip);
    }),
    sentChip: null as Chip | null,
    removeChip: vi.fn(() => true),
    noteInput: vi.fn(),
    tutor: vi.fn(),
    liveOp: vi.fn(),
    snapshot: vi.fn(() => current),
    subscribe: vi.fn((l: (s: SessionSnapshot) => void) => { subscribers.add(l); return () => subscribers.delete(l); }),
    onEvent: vi.fn((l: (e: SessionEvent) => void) => { eventListeners.add(l); return () => eventListeners.delete(l); }),
  };
  return {
    session: session as unknown as Session & typeof session,
    set,
    emit: (e: SessionEvent) => { for (const l of [...eventListeners]) l(e); },
    withChip: (c: Chip) => { session.sentChip = c; set({ ...current, chip: c }); },
  };
}

function fakeLink() {
  let tutor: (raw: unknown) => void = () => {};
  let stage: (raw: unknown) => void = () => {};
  const published: { topic: string; message: unknown }[] = [];
  const link = {
    state: vi.fn(() => ({ state: "idle" as const })),
    subscribe: vi.fn(() => () => {}),
    ensure: vi.fn(async () => {}),
    publish: vi.fn(async (topic: string, message: unknown) => { published.push({ topic, message }); }),
    onTutor: vi.fn((l: (raw: unknown) => void) => { tutor = l; return () => {}; }),
    onStage: vi.fn((l: (raw: unknown) => void) => { stage = l; return () => {}; }),
    setSilenced: vi.fn(),
    close: vi.fn(),
  };
  return { link: link as unknown as TutorLink & typeof link, published, tutor: (raw: unknown) => tutor(raw), stage: (raw: unknown) => stage(raw) };
}

describe("the ask flow", () => {
  let contract: RoomContract;
  beforeAll(async () => { contract = await loadRoomContract(); });

  let core: ReturnType<typeof fakeSession>;
  let room: ReturnType<typeof fakeLink>;
  let order: string[];
  let ack: { play: ReturnType<typeof vi.fn<() => Promise<void>>>; stop: ReturnType<typeof vi.fn<() => void>> };
  let endAck: () => void;
  let flow: AskFlow;
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    core = fakeSession();
    room = fakeLink();
    order = [];
    ack = {
      play: vi.fn(() => { order.push("ack"); return new Promise<void>((resolve) => { endAck = resolve; }); }),
      stop: vi.fn(),
    };
    room.link.publish.mockImplementation(async (topic: string, message: unknown) => { order.push(`publish ${topic}`); room.published.push({ topic, message }); });
    flow = createAskFlow({
      session: core.session, link: room.link, contract, ack, lang: "ar",
      explainThis: { ar: "اشرح لي هذا الجزء.", en: "Explain this part to me." },
      replyTimeoutMs: 20_000,
    });
  });
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("pauses and opens the Discussion and calls the tutor on focus", () => {
    flow.focus();
    expect(core.session.ask).toHaveBeenCalledOnce();
    expect(room.link.ensure).toHaveBeenCalledOnce();
    /* focus alone never unmutes: only a new turn does */
    expect(room.link.setSilenced).not.toHaveBeenCalled();
  });

  it("keeps the agent muted from Send until the Acknowledgement ends, then unmutes", async () => {
    flow.send("سؤال");
    expect(room.link.setSilenced.mock.calls).toEqual([[true]]);
    endAck();
    await flush();
    expect(room.link.setSilenced.mock.calls).toEqual([[true], [false]]);
  });

  it("does not unmute after the Discussion ended while the Acknowledgement played", async () => {
    flow.send("سؤال");
    core.set(snapshot({ discussion: null }));
    room.link.setSilenced.mockClear();
    endAck();
    await flush();
    expect(room.link.setSilenced).not.toHaveBeenCalled();
  });

  it("does not call the tutor when the core will not open a Discussion", () => {
    core.session.ask.mockReturnValueOnce(false);
    flow.focus();
    expect(room.link.ensure).not.toHaveBeenCalled();
  });

  it("plays the Acknowledgement first, then publishes the core's question on topic ask, valid against the room contract", async () => {
    flow.focus();
    expect(flow.send("  ما هو أساس الاستحقاق؟ ")).toBe(true);
    expect(core.session.send).toHaveBeenCalledWith("ما هو أساس الاستحقاق؟");
    await flush();
    expect(order).toEqual(["ack", "publish ask"]);
    expect(room.published[0]!.topic).toBe("ask");
    expect(room.published[0]!.message).toMatchObject({ type: "send", turn: 1, text: "ما هو أساس الاستحقاق؟", moment: "base" });
    expect(flow.state().turns).toEqual([expect.objectContaining({ turn: 1, text: "ما هو أساس الاستحقاق؟", state: "waiting" })]);
  });

  it("waits for the agent before publishing, and still plays the Acknowledgement at once", async () => {
    let arrive: () => void = () => {};
    room.link.ensure.mockImplementationOnce(() => new Promise<void>((resolve) => { arrive = () => { order.push("agent"); resolve(); }; }));
    flow.send("سؤال");
    await flush();
    expect(order).toEqual(["ack"]);
    arrive();
    await flush();
    expect(order).toEqual(["ack", "agent", "publish ask"]);
  });

  it("sends a chip with no words as 'explain this' in the Session's language", async () => {
    core.withChip(chip);
    expect(flow.send("   ")).toBe(true);
    expect(core.session.send).toHaveBeenCalledWith("اشرح لي هذا الجزء.");
    await flush();
    expect(room.published[0]!.message).toMatchObject({ text: "اشرح لي هذا الجزء.", chip });
    expect(flow.state().turns[0]).toMatchObject({ text: "اشرح لي هذا الجزء.", chip });
  });

  it("sends nothing with no words and no chip", () => {
    expect(flow.send("  ")).toBe(false);
    expect(core.session.send).not.toHaveBeenCalled();
    expect(ack.play).not.toHaveBeenCalled();
  });

  it("marks the question failed when the tutor cannot be reached, and republishes the same message on retry without asking the core or playing the ack again", async () => {
    room.link.ensure.mockRejectedValueOnce(new TutorLinkError("unavailable"));
    flow.send("سؤال");
    await flush();
    expect(flow.state().turns[0]).toMatchObject({ state: "failed", failure: "unavailable", retryable: true });
    expect(room.published).toEqual([]);

    expect(flow.retry(1)).toBe(true);
    await flush();
    expect(core.session.send).toHaveBeenCalledOnce();
    expect(ack.play).toHaveBeenCalledOnce();
    expect(flow.state().turns.map((t) => [t.turn, t.state])).toEqual([[1, "waiting"]]);
    expect(room.published[0]!.message).toMatchObject({ type: "send", turn: 1, text: "سؤال" });
  });

  describe("a reply that never comes", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("fails the turn after 20 s with no answer_started, refused or control, and retries it", async () => {
      flow.send("سؤال");
      await vi.advanceTimersByTimeAsync(19_000);
      expect(flow.state().turns[0]!.state).toBe("waiting");
      await vi.advanceTimersByTimeAsync(1_500);
      expect(flow.state().turns[0]).toMatchObject({ state: "failed", failure: "no-reply", retryable: true });
      expect(flow.retry(1)).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(room.published).toHaveLength(2);
      expect(room.published[1]!.message).toMatchObject({ turn: 1 });
    });

    it.each([
      [{ type: "answer_started", turn: 1, answer: "a1", left: 3 }],
      [{ type: "refused", turn: 1, reason: "unavailable" }],
      [{ type: "control", turn: 1, via: "front_door", action: "pause" }],
    ])("does not fail a turn that got %j", async (reply) => {
      flow.send("سؤال");
      await vi.advanceTimersByTimeAsync(10);
      room.tutor(reply);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(flow.state().turns[0]!.state).not.toBe("failed");
    });

    it("starts no timer for a question that never reached the worker", async () => {
      room.link.ensure.mockRejectedValueOnce(new TutorLinkError("closed"));
      flow.send("سؤال");
      await vi.advanceTimersByTimeAsync(30_000);
      expect(flow.state().turns[0]).toMatchObject({ state: "failed", failure: "closed" });
    });
  });

  it("offers a retry for a turn refused as unavailable, and none for a closed Session", async () => {
    flow.send("سؤال");
    await flush();
    room.tutor({ type: "refused", turn: 1, reason: "unavailable" });
    expect(flow.state().turns[0]).toMatchObject({ state: "refused", refusal: "unavailable" });
    expect(flow.retry(1)).toBe(true);
    await flush();
    expect(room.published).toHaveLength(2);
    room.tutor({ type: "refused", turn: 1, reason: "session_closed" });
    expect(flow.retry(1)).toBe(false);
  });

  it("does not publish a question that breaks the room contract", async () => {
    core.session.send.mockReturnValueOnce({ ...sendMessage(1, "x", null), left: -3 });
    flow.send("x");
    await flush();
    expect(room.published).toEqual([]);
    expect(flow.state().turns[0]).toMatchObject({ state: "failed" });
  });

  describe("the tutor's messages", () => {
    beforeEach(async () => {
      flow.send("سؤال");
      await flush();
    });

    it("hands every valid tutor message to the core and shows the answer when it ends, with the interrupted mark", () => {
      const started = { type: "answer_started", turn: 1, answer: "a1", left: 3 };
      room.tutor(started);
      expect(core.session.tutor).toHaveBeenCalledWith(started);
      expect(flow.state().turns[0]!.state).toBe("answering");
      room.tutor({ type: "answer_ended", answer: "a1", text: "أساس الاستحقاق يعني…", interrupted: true });
      expect(flow.state().turns[0]).toMatchObject({ state: "answered", answer: "أساس الاستحقاق يعني…", interrupted: true });
    });

    it("shows a refusal on its turn", () => {
      room.tutor({ type: "refused", turn: 1, reason: "live_answers_used_up" });
      expect(flow.state().turns[0]).toMatchObject({ state: "refused", refusal: "live_answers_used_up" });
    });

    it("leaves a control to the core (no spoken answer)", () => {
      room.tutor({ type: "control", turn: 1, via: "front_door", action: "pause" });
      expect(core.session.tutor).toHaveBeenCalled();
      expect(flow.state().turns[0]!.state).toBe("handled");
    });

    it("drops a message that breaks the contract", () => {
      room.tutor({ type: "answer_ended", answer: "bogus", text: 4 });
      room.tutor({ type: "nonsense" });
      expect(core.session.tutor).not.toHaveBeenCalled();
    });

    it("applies Live answer Ops through the core and drops invalid ones", () => {
      const op = { seq: 0, answer: "a1", op: { op: "remove", target: "a1-x" } };
      room.stage(op);
      expect(core.session.liveOp).toHaveBeenCalledWith(op);
      room.stage({ seq: -1 });
      expect(core.session.liveOp).toHaveBeenCalledOnce();
    });
  });

  it("publishes what the core sends by itself: a cut-off question's cancel and an answer's layout report", async () => {
    core.emit({ type: "ask", message: { type: "cancel", turn: 4 } });
    core.emit({ type: "stage", message: { answer: "a1", layout: { moved: [], overlaps: [], crowded: 0 } } });
    core.emit({ type: "pace", pace: "revision" });
    await flush();
    expect(room.published).toEqual([
      { topic: "ask", message: { type: "cancel", turn: 4 } },
      { topic: "stage", message: { answer: "a1", layout: { moved: [], overlaps: [], crowded: 0 } } },
    ]);
  });

  it("does not fail when the agent has gone and a core message has no one to read it", async () => {
    room.link.publish.mockRejectedValueOnce(new TutorLinkError("unavailable"));
    core.emit({ type: "ask", message: { type: "cancel", turn: 4 } });
    await flush();
  });

  it("clears the chat, stops the Acknowledgement and silences the agent when the Discussion ends", async () => {
    flow.send("سؤال");
    await flush();
    room.link.setSilenced.mockClear();
    core.set(snapshot({ discussion: null }));
    expect(flow.state().turns).toEqual([]);
    expect(room.link.setSilenced).toHaveBeenCalledWith(true);
    expect(ack.stop).toHaveBeenCalled();
    expect(room.link.close).not.toHaveBeenCalled();
    /* a late answer_ended of a turn that is gone changes nothing */
    room.tutor({ type: "answer_ended", answer: "a1", text: "late", interrupted: false });
    expect(flow.state().turns).toEqual([]);
  });

  it("closes the link when the Session ends", () => {
    core.set(snapshot({ ended: "time_up" }));
    expect(room.link.close).toHaveBeenCalled();
  });

  it("counts typing as input and removes the chip through the core", () => {
    flow.typing();
    expect(core.session.noteInput).toHaveBeenCalled();
    expect(flow.removeChip()).toBe(true);
    expect(core.session.removeChip).toHaveBeenCalled();
  });

  it("stops listening when disposed", () => {
    flow.dispose();
    core.emit({ type: "ask", message: { type: "cancel", turn: 1 } });
    expect(room.published).toEqual([]);
  });
});
