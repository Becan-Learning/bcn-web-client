import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session, SessionEvent, SessionSnapshot } from "@becan/player";
import type { AskSend, Chip } from "@becan/stage";
import { createAskFlow, type AskFlow } from "./ask-flow";
import { loadRoomContract, type RoomContract } from "./room-contract";
import { TutorLinkError, type TutorLink } from "./tutor-link";
import { MicError } from "./tutor-room";

const chip: Chip = { id: "cp/choice-b", chain: ["cp", "cp/choice-b"], meaning: "choice", text: "Accrual basis" };

const sendMessage = (turn: number, text: string | undefined, withChip: Chip | null): AskSend => ({
  type: "send", turn, ...(text ? { text } : {}),
  moment: "base",
  position: { lesson: "l1", release: "20261201-1200", topic: "t1", pace: "standard", sentence: 2 },
  base: { elements: [], free: [[34, 26, 932, 508]], said: [] },
  history: { earlier: [], current: [] },
  left: 4,
  ...(withChip ? { chip: withChip } : {}),
});

const snapshot = (over: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  phase: "topic", lesson: "l1", manifest: null, topic: "t1", pace: "standard", paces: ["detailed", "standard", "revision"], topicPace: "standard", resume: null, next: null, back: null,
  loading: false, playback: null, error: null, discussion: null, chip: null, liveAnswersLeft: null, secondsLeft: null, ended: null, slide: null, ...over,
});

/** A fake core with what the frame needs: it keeps the listeners, numbers the questions and opens the discussion at the question */
function fakeSession() {
  let current = snapshot();
  let turn = 0;
  /** The spoken turn between `open` and `send` or `cancel`, as the core keeps it */
  let listening: number | null = null;
  const subscribers = new Set<(s: SessionSnapshot) => void>();
  const eventListeners = new Set<(e: SessionEvent) => void>();
  const set = (s: SessionSnapshot) => { current = s; for (const l of [...subscribers]) l(s); };
  const session = {
    ask: vi.fn(() => { set({ ...current, discussion: current.discussion ?? { opened: "base", turns: 0 } }); return true; }),
    open: vi.fn(() => {
      listening ??= ++turn;
      set({ ...current, discussion: current.discussion ?? { opened: "base", turns: 0 } });
      return { type: "open" as const, turn: listening };
    }),
    send: vi.fn((text?: string) => {
      const mine = listening ?? ++turn;
      listening = null;
      set({ ...current, discussion: { opened: "base", turns: mine }, chip: null });
      return sendMessage(mine, text, session.sentChip);
    }),
    cancel: vi.fn(() => {
      if (listening === null) return null;
      const mine = listening;
      listening = null;
      return { type: "cancel" as const, turn: mine };
    }),
    sentChip: null as Chip | null,
    removeChip: vi.fn(() => true),
    noteInput: vi.fn(),
    tutor: vi.fn(),
    liveOp: vi.fn(),
    tutorGone: vi.fn(),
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
  let lost: () => void = () => {};
  let gone: () => void = () => {};
  const published: { topic: string; message: unknown }[] = [];
  const link = {
    state: vi.fn(() => ({ state: "idle" as const })),
    subscribe: vi.fn(() => () => {}),
    ensure: vi.fn(async () => {}),
    publish: vi.fn(async (topic: string, message: unknown) => { published.push({ topic, message }); }),
    onTutor: vi.fn((l: (raw: unknown) => void) => { tutor = l; return () => {}; }),
    onStage: vi.fn((l: (raw: unknown) => void) => { stage = l; return () => {}; }),
    setSilenced: vi.fn(),
    prepareMic: vi.fn(async () => true),
    setMicLive: vi.fn<(live: boolean) => Promise<void>>(async () => {}),
    micHandle: vi.fn((): object | null => ({})),
    releaseMic: vi.fn<(handle?: object) => void>(),
    onMicLost: vi.fn((l: () => void) => { lost = l; return () => {}; }),
    onGone: vi.fn((l: () => void) => { gone = l; return () => {}; }),
    close: vi.fn(),
  };
  return { link: link as unknown as TutorLink & typeof link, published, tutor: (raw: unknown) => tutor(raw), stage: (raw: unknown) => stage(raw), lose: () => lost(), leave: () => gone() };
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
    room.link.prepareMic.mockImplementation(async () => { order.push("mic ready"); return true; });
    room.link.setMicLive.mockImplementation(async (live: boolean) => { order.push(live ? "mic live" : "mic muted"); });
    room.link.releaseMic.mockImplementation(() => { order.push("mic stop"); });
    flow = createAskFlow({
      session: core.session, link: room.link, contract, ack, lang: "ar",
      explainThis: { ar: "اشرح لي هذا الجزء.", en: "Explain this part to me." },
      replyTimeoutMs: 20_000,
      listenCapMs: 60_000,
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

  describe("the tutor gone (the agent left or the room dropped)", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("ends an answer still playing as interrupted, through the core, instead of leaving it on 'Explaining now…'", async () => {
      flow.send("سؤال");
      await vi.advanceTimersByTimeAsync(0);
      room.tutor({ type: "answer_started", turn: 1, answer: "a1", left: 3 });
      room.leave();
      expect(core.session.tutorGone).toHaveBeenCalledOnce();
      expect(flow.state().turns[0]).toMatchObject({ state: "answered", interrupted: true, answer: null, failure: null });
      /* A second notice (the room drops after the agent left) finds nothing playing */
      room.leave();
      expect(flow.state().turns[0]).toMatchObject({ state: "answered", interrupted: true });
    });

    it("fails a question still waiting for its first reply at once, not after 20 s, and its retry calls the tutor again", async () => {
      flow.send("سؤال");
      await vi.advanceTimersByTimeAsync(1_000);
      room.leave();
      expect(core.session.tutorGone).toHaveBeenCalledOnce();
      expect(flow.state().turns[0]).toMatchObject({ state: "failed", failure: "unavailable", retryable: true });
      expect(vi.getTimerCount()).toBe(0);
      expect(flow.retry(1)).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(room.link.ensure).toHaveBeenCalledTimes(2);
      expect(room.published).toHaveLength(2);
    });

    it("leaves answered, refused and handled turns as they were", async () => {
      flow.send("one");
      await vi.advanceTimersByTimeAsync(0);
      room.tutor({ type: "answer_started", turn: 1, answer: "a1", left: 3 });
      room.tutor({ type: "answer_ended", answer: "a1", text: "done", interrupted: false });
      flow.send("two");
      await vi.advanceTimersByTimeAsync(0);
      room.tutor({ type: "refused", turn: 2, reason: "unavailable" });
      flow.send("three");
      await vi.advanceTimersByTimeAsync(0);
      room.tutor({ type: "control", turn: 3, via: "front_door", action: "pause" });
      const before = flow.state().turns;
      room.leave();
      expect(flow.state().turns).toEqual(before);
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
    core.emit({ type: "stage", message: { answer: "a1", layout: { moved: [], overlaps: [], crowded: 0, skipped: [] } } });
    core.emit({ type: "pace", pace: "revision" });
    await flush();
    expect(room.published).toEqual([
      { topic: "ask", message: { type: "cancel", turn: 4 } },
      { topic: "stage", message: { answer: "a1", layout: { moved: [], overlaps: [], crowded: 0, skipped: [] } } },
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

  describe("asking by voice", () => {
    /** Lets the promises (preparation, publishing, opening the mic) run */
    const listening = async () => {
      flow.listen();
      await flush();
    };

    it("pauses at once, silences the agent's voice, and goes getting-ready, then listening once the mic is live after open", async () => {
      flow.listen();
      expect(core.session.open).toHaveBeenCalledOnce();
      expect(room.link.setSilenced.mock.calls).toEqual([[true]]);
      expect(ack.stop).toHaveBeenCalled();
      expect(flow.state().voice).toEqual({ phase: "getting-ready" });
      await flush();
      expect(flow.state().voice).toEqual({ phase: "listening" });
      /* the mic is prepared muted, open goes out, and only then does the mic go live */
      expect(order).toEqual(["mic ready", "publish ask", "mic live"]);
      expect(room.published).toEqual([{ topic: "ask", message: { type: "open", turn: 1 } }]);
    });

    it("keeps the mic shut while getting ready: not live before the agent has the open", async () => {
      let ready: (value: boolean) => void = () => {};
      room.link.prepareMic.mockImplementationOnce(() => new Promise<boolean>((resolve) => { ready = resolve; }));
      flow.listen();
      await flush();
      expect(flow.state().voice).toEqual({ phase: "getting-ready" });
      expect(room.link.setMicLive).not.toHaveBeenCalled();
      expect(room.published).toEqual([]);
      ready(true);
      await flush();
      expect(order).toEqual(["publish ask", "mic live"]);
    });

    it("does nothing while a spoken question is already in progress", async () => {
      await listening();
      flow.listen();
      expect(core.session.open).toHaveBeenCalledOnce();
    });

    it("sends: mutes the mic, plays the Acknowledgement, publishes send with no text, then stops the capture, in that order", async () => {
      await listening();
      order.length = 0;
      expect(flow.sendVoice()).toBe(true);
      expect(core.session.send).toHaveBeenCalledWith();
      await flush();
      expect(order).toEqual(["ack", "mic muted", "publish ask", "mic stop"]);
      const sent = room.published[1]!.message as Record<string, unknown>;
      expect(sent).toMatchObject({ type: "send", turn: 1, moment: "base" });
      expect("text" in sent).toBe(false);
      expect(flow.state().voice).toEqual({ phase: "idle" });
      expect(flow.state().turns).toEqual([expect.objectContaining({ turn: 1, text: "", spoken: true, state: "waiting", retryable: false })]);
    });

    it("keeps the agent muted from Send until the Acknowledgement ends", async () => {
      await listening();
      flow.sendVoice();
      expect(room.link.setSilenced.mock.calls).toEqual([[true], [true]]);
      endAck();
      await flush();
      expect(room.link.setSilenced.mock.calls.at(-1)).toEqual([false]);
    });

    it("shows what was heard as the student's turn, and does not unmute after the cancelled press's pending Acknowledgement", async () => {
      await listening();
      flow.sendVoice();
      await flush();
      room.tutor({ type: "heard", turn: 1, text: "ما هو أساس الاستحقاق؟" });
      expect(core.session.tutor).toHaveBeenCalledWith({ type: "heard", turn: 1, text: "ما هو أساس الاستحقاق؟" });
      expect(flow.state().turns[0]).toMatchObject({ text: "ما هو أساس الاستحقاق؟", spoken: true });
      room.tutor({ type: "answer_started", turn: 1, answer: "a1", left: 3 });
      room.tutor({ type: "answer_ended", answer: "a1", text: "الجواب", interrupted: false });
      expect(flow.state().turns[0]).toMatchObject({ state: "answered", answer: "الجواب" });
    });

    it("answers a spoken question with a control: the heard turn, then the line for what was done, and the reply timeout is cleared", async () => {
      await listening();
      flow.sendVoice();
      await flush();
      room.tutor({ type: "heard", turn: 1, text: "خلّ الشرح أبسط" });
      /* The core is what changes the Pace; the frame reads what it did */
      core.session.tutor.mockImplementationOnce(() => core.set({ ...core.session.snapshot(), pace: "revision" }));
      room.tutor({ type: "control", turn: 1, via: "front_door", action: "set_pace", pace: "revision" });
      expect(core.session.tutor).toHaveBeenCalledWith({ type: "control", turn: 1, via: "front_door", action: "set_pace", pace: "revision" });
      expect(flow.state().turns[0]).toMatchObject({
        text: "خلّ الشرح أبسط", spoken: true, state: "handled", control: { action: "set_pace", pace: "revision", unchanged: false },
      });
    });

    it("says the Pace is unchanged when the core left it as it was", async () => {
      await listening();
      flow.sendVoice();
      await flush();
      room.tutor({ type: "control", turn: 1, via: "front_door", action: "set_pace", pace: "standard" });
      expect(flow.state().turns[0]!.control).toEqual({ action: "set_pace", pace: "standard", unchanged: true });
    });

    it("answers a spoken question whose words never arrived with a control just the same", async () => {
      await listening();
      flow.sendVoice();
      await flush();
      room.tutor({ type: "control", turn: 1, via: "front_door", action: "end_session" });
      expect(flow.state().turns[0]).toMatchObject({ text: "", spoken: true, state: "handled", control: { action: "end_session" } });
    });

    it("cancel while listening stops the capture and publishes cancel for the same turn", async () => {
      await listening();
      order.length = 0;
      flow.cancelVoice();
      await flush();
      expect(flow.state().voice).toEqual({ phase: "idle" });
      expect(order).toEqual(["mic stop", "publish ask"]);
      expect(room.published.at(-1)).toEqual({ topic: "ask", message: { type: "cancel", turn: 1 } });
      expect(ack.play).not.toHaveBeenCalled();
      expect(flow.state().turns).toEqual([]);
    });

    it("cancel while getting ready ends the preparation, and a cancel follows an open that was already on its way", async () => {
      let ready: (value: boolean) => void = () => {};
      room.link.prepareMic.mockImplementationOnce(() => new Promise<boolean>((resolve) => { ready = resolve; }));
      flow.listen();
      flow.cancelVoice();
      expect(flow.state().voice).toEqual({ phase: "idle" });
      expect(room.link.releaseMic).toHaveBeenCalled();
      ready(false);
      await flush();
      expect(room.link.setMicLive).not.toHaveBeenCalled();

      /* cancelled during the publish of open: the open went out, so a second cancel closes the worker's window */
      let release: () => void = () => {};
      room.link.publish.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; }));
      room.published.length = 0;
      flow.listen();
      await flush();
      flow.cancelVoice();
      release();
      await flush();
      expect(room.link.setMicLive).not.toHaveBeenCalled();
      expect(room.published.at(-1)).toEqual({ topic: "ask", message: { type: "cancel", turn: 2 } });
    });

    it.each([
      [new MicError("denied"), "denied"],
      [new MicError("no-device"), "no-device"],
      [new MicError("busy"), "busy"],
      [new TutorLinkError("timeout"), "timeout"],
      [new TutorLinkError("closed"), "closed"],
    ] as const)("fails with %s and leaves typing available: the capture stopped and the core's open is cancelled", async (error, failure) => {
      room.link.prepareMic.mockRejectedValueOnce(error);
      await listening();
      expect(flow.state().voice).toEqual({ phase: "failed", failure });
      expect(room.link.releaseMic).toHaveBeenCalled();
      expect(room.link.setMicLive).not.toHaveBeenCalled();
      expect(core.session.cancel).toHaveBeenCalledOnce();
      /* a typed question still goes, and the failure goes away with it */
      expect(flow.send("سؤال")).toBe(true);
      expect(flow.state().voice).toEqual({ phase: "idle" });
    });

    it("lets the student press Ask again after a failure, with a new turn", async () => {
      room.link.prepareMic.mockRejectedValueOnce(new MicError("denied"));
      await listening();
      await listening();
      expect(flow.state().voice).toEqual({ phase: "listening" });
      expect(room.published).toEqual([{ topic: "ask", message: { type: "open", turn: 2 } }]);
    });

    it("clears the failure when the student focuses or types in the box", async () => {
      room.link.prepareMic.mockRejectedValueOnce(new MicError("denied"));
      await listening();
      flow.focus();
      expect(flow.state().voice).toEqual({ phase: "idle" });
    });

    it("says so when the core will not take the question yet, and opens nothing", async () => {
      core.session.open.mockReturnValueOnce(null as never);
      flow.listen();
      expect(flow.state().voice).toEqual({ phase: "failed", failure: "not-ready" });
      expect(room.link.prepareMic).not.toHaveBeenCalled();
      expect(room.link.setSilenced).not.toHaveBeenCalled();
    });

    it("releases only the mic it sent, so an Ask pressed during a slow send keeps its own mic", async () => {
      const first = {};
      const second = {};
      room.link.micHandle.mockReturnValueOnce(first).mockReturnValue(second);
      await listening();
      let finish: () => void = () => {};
      room.link.publish.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
      flow.sendVoice();
      await flush();
      /* a new Ask while the first send is still being published */
      await listening();
      expect(flow.state().voice).toEqual({ phase: "listening" });
      room.link.releaseMic.mockClear();
      finish();
      await flush();
      expect(room.link.releaseMic.mock.calls).toEqual([[first]]);
      expect(flow.state().voice).toEqual({ phase: "listening" });
    });

    it("fails when the open cannot be published", async () => {
      room.link.publish.mockRejectedValueOnce(new TutorLinkError("unavailable"));
      await listening();
      expect(flow.state().voice).toEqual({ phase: "failed", failure: "unavailable" });
      expect(room.link.setMicLive).not.toHaveBeenCalled();
      expect(room.link.releaseMic).toHaveBeenCalled();
    });

    it("does not take a typed send while a spoken question is in progress", async () => {
      await listening();
      expect(flow.send("نصّ")).toBe(false);
      expect(core.session.send).not.toHaveBeenCalled();
    });

    it("ends the question and stops the mic when the Discussion ends under it (Continue): the core's cancel arrives as an event", async () => {
      await listening();
      core.emit({ type: "ask", message: { type: "cancel", turn: 1 } });
      expect(flow.state().voice).toEqual({ phase: "idle" });
      expect(room.link.releaseMic).toHaveBeenCalled();
    });

    it("says so when the room is lost while listening", async () => {
      await listening();
      room.lose();
      expect(flow.state().voice).toEqual({ phase: "failed", failure: "unavailable" });
      expect(core.session.cancel).toHaveBeenCalled();
    });

    it("sends by itself at the length cap", async () => {
      vi.useFakeTimers();
      try {
        flow.listen();
        await vi.advanceTimersByTimeAsync(0);
        expect(flow.state().voice).toEqual({ phase: "listening" });
        await vi.advanceTimersByTimeAsync(59_000);
        expect(core.session.send).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1_500);
        expect(core.session.send).toHaveBeenCalledOnce();
        expect(flow.state().voice).toEqual({ phase: "idle" });
      } finally {
        vi.useRealTimers();
      }
    });

    it("marks a spoken question failed when its send cannot be published, with no retry (the recording is gone)", async () => {
      await listening();
      room.link.publish.mockRejectedValueOnce(new TutorLinkError("unavailable"));
      flow.sendVoice();
      await flush();
      expect(flow.state().turns[0]).toMatchObject({ state: "failed", failure: "unavailable", retryable: false, spoken: true });
      expect(room.link.releaseMic).toHaveBeenCalled();
      expect(flow.retry(1)).toBe(false);
    });

    it("keeps the first reply timer running for a spoken question, and restarts it when heard arrives", async () => {
      vi.useFakeTimers();
      try {
        flow.listen();
        await vi.advanceTimersByTimeAsync(0);
        flow.sendVoice();
        await vi.advanceTimersByTimeAsync(15_000);
        room.tutor({ type: "heard", turn: 1, text: "سؤال" });
        await vi.advanceTimersByTimeAsync(15_000);
        expect(flow.state().turns[0]!.state).toBe("waiting");
        await vi.advanceTimersByTimeAsync(6_000);
        expect(flow.state().turns[0]).toMatchObject({ state: "failed", failure: "no-reply" });
      } finally {
        vi.useRealTimers();
      }
    });

    it("shows a refusal with no transcript on the spoken turn", async () => {
      await listening();
      flow.sendVoice();
      await flush();
      room.tutor({ type: "refused", turn: 1, reason: "unavailable" });
      expect(flow.state().turns[0]).toMatchObject({ state: "refused", refusal: "unavailable", text: "", spoken: true });
    });

    it("stops the capture when disposed", async () => {
      await listening();
      room.link.releaseMic.mockClear();
      flow.dispose();
      expect(room.link.releaseMic).toHaveBeenCalled();
    });

    it("an Ask pressed during a Live answer silences it at once and leaves the drawing to the core", async () => {
      flow.send("سؤال");
      await flush();
      room.tutor({ type: "answer_started", turn: 1, answer: "a1", left: 3 });
      room.link.setSilenced.mockClear();
      core.session.liveOp.mockClear();
      flow.listen();
      expect(room.link.setSilenced).toHaveBeenCalledWith(true);
      /* the old Acknowledgement ending later must not unmute the cut answer */
      endAck();
      await flush();
      expect(room.link.setSilenced).not.toHaveBeenCalledWith(false);
      /* the cut answer reports itself interrupted; what was released stays */
      room.tutor({ type: "answer_ended", answer: "a1", text: "نصف الجواب", interrupted: true });
      expect(flow.state().turns[0]).toMatchObject({ state: "answered", interrupted: true });
    });
  });
  describe("the Live answer cap", () => {
    it("is blocked from the core's count of none left, and publishes the change", () => {
      const seen: (string | null)[] = [];
      flow.subscribe(() => seen.push(flow.state().blocked));
      expect(flow.state().blocked).toBeNull();
      core.set(snapshot({ liveAnswersLeft: 2 }));
      expect(flow.state().blocked).toBeNull();
      core.set(snapshot({ liveAnswersLeft: 0 }));
      expect(flow.state().blocked).toBe("live_answers_used_up");
      expect(seen).toContain("live_answers_used_up");
    });

    it("does nothing on focus, send or Ask by voice at the cap", async () => {
      core.set(snapshot({ liveAnswersLeft: 0 }));
      flow.focus();
      expect(flow.send("سؤال")).toBe(false);
      flow.listen();
      await flush();
      expect(core.session.ask).not.toHaveBeenCalled();
      expect(core.session.send).not.toHaveBeenCalled();
      expect(core.session.open).not.toHaveBeenCalled();
      expect(room.published).toEqual([]);
      expect(flow.state().voice).toEqual({ phase: "idle" });
    });

    it("cancels a spoken question being listened to when the cap is reached", async () => {
      flow.listen();
      await vi.waitFor(() => expect(flow.state().voice.phase).toBe("listening"));
      core.set(snapshot({ discussion: { opened: "base", turns: 0 }, liveAnswersLeft: 0 }));
      expect(flow.state().voice).toEqual({ phase: "idle" });
      expect(core.session.cancel).toHaveBeenCalled();
      expect(room.published.at(-1)).toEqual({ topic: "ask", message: { type: "cancel", turn: 1 } });
    });

    it("blocks after a grant_spent or session_closed refusal, which a later count does not lift", async () => {
      flow.send("سؤال");
      await flush();
      room.tutor({ type: "refused", turn: 1, reason: "grant_spent" });
      expect(flow.state().blocked).toBe("grant_spent");
      core.set(snapshot({ liveAnswersLeft: 4 }));
      expect(flow.state().blocked).toBe("grant_spent");
      expect(flow.send("again")).toBe(false);
    });

    it("does not block on an unavailable refusal", async () => {
      flow.send("سؤال");
      await flush();
      room.tutor({ type: "refused", turn: 1, reason: "unavailable" });
      expect(flow.state().blocked).toBeNull();
    });
  });
});

describe("control lines", () => {
  it("keep the place they named when the turn was handled, whatever the lesson moves to after", async () => {
    const contract = await loadRoomContract();
    const core = fakeSession();
    const room = fakeLink();
    let title = "Topic Two";
    const flow = createAskFlow({
      session: core.session, link: room.link, contract, ack: { play: vi.fn(async () => {}), stop: vi.fn() }, lang: "ar",
      explainThis: { ar: "x", en: "y" }, placeOf: (lesson, topic) => (lesson === "l2" && topic === "t2" ? title : null),
    });
    flow.focus();
    flow.send("روح للموضوع الثاني");
    room.tutor({ type: "control", turn: 1, via: "front_door", action: "jump", target: { lesson: "l2", topic: "t2" } });
    title = "Something else now";
    flow.focus();
    expect(flow.state().turns[0]!.control).toEqual({ action: "jump", place: "Topic Two" });
    flow.dispose();
  });

  it("are written at the Live answer cap too: a control never spends an answer and never blocks", async () => {
    const contract = await loadRoomContract();
    const core = fakeSession();
    const room = fakeLink();
    core.set({ ...core.session.snapshot(), liveAnswersLeft: 0 });
    const flow = createAskFlow({ session: core.session, link: room.link, contract, ack: { play: vi.fn(async () => {}), stop: vi.fn() }, lang: "ar", explainThis: { ar: "x", en: "y" } });
    expect(flow.state().blocked).toBe("live_answers_used_up");
    core.session.ask();
    core.session.send("خلّصنا");
    room.tutor({ type: "control", turn: 1, via: "front_door", action: "pause" });
    expect(core.session.tutor).toHaveBeenCalledWith({ type: "control", turn: 1, via: "front_door", action: "pause" });
    expect(flow.state().blocked).toBe("live_answers_used_up");
    flow.dispose();
  });
});
