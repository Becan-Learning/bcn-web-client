import { QUESTION_MAX_CHARS, type Lang, type Pace, type Session, type SessionSnapshot } from "@becan/player";
import type { Chip, Control, Refused } from "@becan/stage";
import type { AckPlayer } from "./ack-clip";
import type { RoomContract } from "./room-contract";
import type { LinkFailure, TutorLink } from "./tutor-link";
import { TutorLinkError } from "./tutor-link";
import { MicError, type MicFailure } from "./tutor-room";

/* «اسأل» (Ask) by typing (W4) and by voice (W6): what sits between the text box, the session core and the tutor link. A frame only, with no React, so it is tested with a fake core and link.

   - `focus()` — the student's intent: the core pauses the explanation and opens a discussion (ADR 0009) and we request the agent. Clicking the stage alone does not reach here.
   - `send(text)` — the acknowledgement plays at once (and the agent's voice is muted until it ends so they do not overlap), then the message the core builds
     (`session.send`) is published on the `ask` topic after checking the room contract, and after the agent arrives (sending calls for it if it is not present: it went idle
     after 60 seconds or the box was never focused). A question with no reply (`answer_started`, `refused` or `control`) within 20 seconds is marked
     failed with a retry button. A retry publishes the same message (the same question) and does not call `session.send` again nor repeat the acknowledgement.
     A slide with no words asks «اشرح لي هذا» (Explain this to me) in the session language.
   - `listen()` — ask by voice (W6): the core pauses the explanation and opens the question (`session.open()`), and the agent's voice is muted at once (the worker
     cuts its answer at `open`; what was drawn stays), then `prepareMic()` (permission and the tutor together) and `open` is published and then the mic opens. **The mic is live
     only between `open` and `send` or `cancel`.** `sendVoice()` mutes the mic, plays the acknowledgement, and publishes `send` with no text (the core builds it) then stops
     the capture; `cancelVoice()` stops it and publishes `cancel`. The speech has no text until `heard` arrives, and then its text appears as the student's question. No retry
     for a spoken question (the worker threw its recording away): the student presses «اسأل» again. The length cap is 110 seconds, after which it is sent on its own (the worker keeps 120).
   - Incoming: `tutor` goes to `session.tutor()` and `stage` to `session.liveOp()`, and what the core emits itself (cancelling a heard question, the layout
     report) is published on its topic.
   - The tutor gone (the agent left or the room dropped, `link.onGone`): the core's `tutorGone()` ends a playing answer as interrupted (Session time stops counting it as
     playing), its turn shows the interruption mark instead of «يشرح الآن…» (Explaining now…), and a question still waiting for its first reply fails at once with a retry
     instead of running out its 20 seconds (the retry calls the tutor again).
   - The cap (W8): `blocked` in the state. From `liveAnswersLeft === 0` in the core snapshot (updated by `answer_started.left` and the
     `live_answers_used_up` rejection) or from a `grant_spent`/`session_closed` rejection (it stays to the end of the session). Then `focus`, `send` and `listen` do
     nothing, and a running spoken question is cancelled; the current conversation, the «كمّل» (Continue) button and the rest of the screen stay as they are.
   - The conversation the box shows (a question, the answer text, the interruption mark, the rejection) is kept by this unit for one discussion; when the discussion ends
     (continue, a jump, the end of the session) it is cleared and the agent's voice is muted. */

/** The question box takes at most `QUESTION_MAX_CHARS` characters, the room contract's limit (the core refuses a longer question). Counted in code points, as the contract counts,
    not UTF-16 units, so `maxLength` (which counts units) is not used. Typing at the limit is refused; a paste that overflows keeps what fits. */
export function capQuestion(previous: string, next: string): string {
  const chars = Array.from(next);
  if (chars.length <= QUESTION_MAX_CHARS) return next;
  return Array.from(previous).length >= QUESTION_MAX_CHARS ? previous : chars.slice(0, QUESTION_MAX_CHARS).join("");
}

export type TurnState = "waiting" | "answering" | "answered" | "handled" | "refused" | "failed";

export type TurnFailure = LinkFailure | "no-reply";

/** What the front door's command did, as it is told to the student in the conversation. It is kept complete at the moment the command arrives (the jump's title and the Pace's outcome)
    so an old line does not change with the navigation that comes after it. */
export type ControlSummary =
  /** `place`: the target's title in the explanation language as it was when the command arrived, or null if it was not known */
  | { action: "jump"; place: string | null }
  | { action: "repeat_topic" }
  | { action: "resume" }
  | { action: "pause" }
  /** `unchanged`: the session's Pace after the command is the one before it (the Pace requested was already the current one) */
  | { action: "set_pace"; pace: Pace; unchanged: boolean }
  | { action: "end_session" }
  | { action: "unsupported"; what: "speed" | "language" | "other" };

/** `paceBefore`: the session's Pace before the core carries out the command; `place`: resolves the jump target's title. The Pace is read from what the core did
    (`paceAfter`), not from a rule that duplicates its rule. */
export function summarizeControl(
  control: Control,
  state: { paceBefore: Pace; paceAfter: Pace },
  place: (lesson: string, topic: string | null) => string | null,
): ControlSummary {
  switch (control.action) {
    case "jump":
      return { action: "jump", place: place(control.target.lesson, control.target.topic ?? null) };
    case "set_pace":
      return { action: "set_pace", pace: control.pace, unchanged: state.paceBefore === state.paceAfter };
    case "unsupported":
      return { action: "unsupported", what: control.what === "speed" || control.what === "language" ? control.what : "other" };
    case "repeat_topic":
    case "resume":
    case "pause":
    case "end_session":
      return { action: control.action };
  }
}

export type ChatTurn = {
  turn: number;
  /** What the student wrote, or the text of their speech (`heard`); empty for a spoken question whose text has not arrived yet */
  text: string;
  /** A spoken question */
  spoken: boolean;
  chip: Chip | null;
  state: TurnState;
  /** The answer text as the student heard it (`answer_ended`) */
  answer: string | null;
  interrupted: boolean;
  refusal: Refused["reason"] | null;
  failure: TurnFailure | null;
  /** A command the tutor carried out instead of answering (`control`); the question then has no spoken answer */
  control: ControlSummary | null;
  /** We have the built message so it can be republished (what violated the contract has no message) */
  retryable: boolean;
};

/** `not-ready`: the core does not accept the question now (before the greeting) */
export type VoiceFailure = MicFailure | LinkFailure | "not-ready";

/** The spoken question: `getting-ready` (permission and the tutor, the mic muted) then `listening` (the mic live) */
export type VoiceState =
  | { phase: "idle" }
  | { phase: "getting-ready" }
  | { phase: "listening" }
  | { phase: "failed"; failure: VoiceFailure };

/** Why there is no question from now on (W8): the live-answer cap (from the count or from the worker's rejection), or the worker's rejection for the session's time (`grant_spent`) or
    for its closing (`session_closed`). The end of the session itself is shown by W3 from the heartbeat; here only the question is disabled and the session is not ended. */
export type AskBlock = Exclude<Refused["reason"], "unavailable">;

export type AskState = { turns: ChatTurn[]; voice: VoiceState; blocked: AskBlock | null };

export type AskFlow = {
  state(): AskState;
  subscribe(listener: () => void): () => void;
  /** Intent: focusing the text box. Pauses the explanation, opens a discussion and requests the agent. */
  focus(): void;
  /** Removes the slide from the question being written */
  removeChip(): boolean;
  /** The student is typing: the core counts it as activity (idleness does not end a session in which someone is typing) */
  typing(): void;
  /** Sends a question (or the slide alone). false if there is nothing to send or the core did not accept. */
  send(text: string): boolean;
  /** Ask by voice: pauses the explanation and opens the mic for the question. Nothing if a spoken question is running. */
  listen(): void;
  /** Send the spoken question: mutes the mic, plays the acknowledgement and publishes `send`. false if the mic was not live. */
  sendVoice(): boolean;
  /** Cancel the spoken question (while preparing or listening): stops the mic and publishes `cancel` */
  cancelVoice(): void;
  /** Republishes the same message for a question that failed to arrive or got no reply, or was rejected with `unavailable` */
  retry(turn: number): boolean;
  dispose(): void;
};

export type AskFlowOptions = {
  session: Session;
  link: TutorLink;
  contract: RoomContract;
  ack: AckPlayer;
  lang: Lang;
  /** The slide-without-words question, in the session language */
  explainThis: Record<Lang, string>;
  /** The title of the lesson or topic a jump goes to, in the explanation language (for the line said in the conversation); null if not known */
  placeOf?: (lesson: string, topic: string | null) => string | null;
  /** The longest wait for the agent's first reply after publishing (20 seconds by default) */
  replyTimeoutMs?: number;
  /** The longest listening before the spoken question is sent on its own (110 seconds by default) */
  listenCapMs?: number;
};

const IDLE: VoiceState = { phase: "idle" };

export function createAskFlow({ session, link, contract, ack, lang, explainThis, placeOf, replyTimeoutMs = 20_000, listenCapMs = 110_000 }: AskFlowOptions): AskFlow {
  let turns: ChatTurn[] = [];
  let voice: VoiceState = IDLE;
  /** Increases with every start or end of a spoken question: whatever arrives late from an old preparation does not open the mic */
  let voiceRun = 0;
  let voiceTurn: number | null = null;
  /** `open` was published for the current turn or its publishing began: otherwise no worker needs a `cancel` */
  let openAttempted = false;
  let capTimer: ReturnType<typeof setTimeout> | undefined;
  /** The worker's rejection for the session's time or its closing: no question after it */
  let refusedBy: Exclude<AskBlock, "live_answers_used_up"> | null = null;
  const blockedNow = (): AskBlock | null => refusedBy ?? (session.snapshot().liveAnswersLeft === 0 ? "live_answers_used_up" : null);
  let lastBlocked = blockedNow();
  let state: AskState = { turns, voice, blocked: lastBlocked };
  const listeners = new Set<() => void>();
  /** `answer_started` links the answer id to the question, and `answer_ended` carries nothing else */
  const answers = new Map<string, number>();
  let disposed = false;
  /** The built messages by question, for retry */
  const built = new Map<number, ReturnType<RoomContract["ask"]>>();
  const replyTimers = new Map<number, ReturnType<typeof setTimeout>>();
  /** Increases whenever a discussion ends: whatever started in an earlier discussion does not bring the sound back */
  let epoch = 0;

  const publish = () => {
    lastBlocked = blockedNow();
    state = { turns, voice, blocked: lastBlocked };
    for (const listener of [...listeners]) listener();
  };
  const patch = (turn: number, change: Partial<ChatTurn>) => {
    if (!turns.some((t) => t.turn === turn)) return;
    turns = turns.map((t) => (t.turn === turn ? { ...t, ...change } : t));
    publish();
  };

  const clearReply = (turn: number) => {
    clearTimeout(replyTimers.get(turn));
    replyTimers.delete(turn);
  };
  const clearReplies = () => {
    for (const timer of replyTimers.values()) clearTimeout(timer);
    replyTimers.clear();
  };

  const startReplyTimer = (turn: number) => {
    clearReply(turn);
    replyTimers.set(turn, setTimeout(() => {
      replyTimers.delete(turn);
      const t = turns.find((x) => x.turn === turn);
      if (t && t.state === "waiting") patch(turn, { state: "failed", failure: "no-reply" });
    }, replyTimeoutMs));
  };

  const post = async (message: ReturnType<RoomContract["ask"]>, turn: number) => {
    try {
      /* Synchronous up to here (we are inside the student's press): the audio is opened in `ensure()` before any waiting */
      await link.ensure();
      await link.publish("ask", message);
      if (!disposed) startReplyTimer(turn);
    } catch (error) {
      const failure = error instanceof TutorLinkError ? error.failure : "unavailable";
      if (!(error instanceof TutorLinkError)) console.error("Sending the question failed", error);
      if (!disposed) patch(turn, { state: "failed", failure });
    }
  };

  /** The acknowledgement at once in the press of send, and the agent's voice muted until it ends so they do not overlap, then the mute is lifted unless the discussion ended
      or a new spoken question started in the meantime */
  const acknowledge = () => {
    link.setSilenced(true);
    const mine = ++epoch;
    void ack.play().then(() => {
      if (!disposed && epoch === mine) link.setSilenced(false);
    });
  };

  const ask = (question: string) => {
    const message = session.send(question);
    if (!message) return false;
    /* The acknowledgement before anything else after the core accepts, inside the student's own press */
    acknowledge();
    let checked;
    try {
      checked = contract.ask(message);
    } catch (error) {
      console.error("The question breaks the room contract", error);
      turns = [...turns, blank(message.turn, question, message.chip ?? null, { state: "failed", failure: "unavailable", retryable: false })];
      publish();
      return true;
    }
    built.set(message.turn, checked);
    turns = [...turns, blank(message.turn, question, message.chip ?? null)];
    publish();
    void post(checked, message.turn);
    return true;
  };

  const onTutor = (raw: unknown) => {
    const message = contract.tutor(raw);
    if (!message) return;
    /* What is said in the line is computed before the core moves (the target's title from the snapshot before the jump, and the Pace before and after the command) */
    const paceBefore = session.snapshot().pace;
    const place = message.type === "control" && message.action === "jump" ? (placeOf?.(message.target.lesson, message.target.topic ?? null) ?? null) : null;
    session.tutor(message);
    const paceAfter = session.snapshot().pace;
    switch (message.type) {
      case "answer_started":
        clearReply(message.turn);
        answers.set(message.answer, message.turn);
        patch(message.turn, { state: "answering" });
        return;
      case "answer_ended": {
        const turn = answers.get(message.answer);
        if (turn !== undefined) patch(turn, { state: "answered", answer: message.text, interrupted: message.interrupted });
        return;
      }
      case "refused":
        clearReply(message.turn);
        if (message.reason === "grant_spent" || message.reason === "session_closed") refusedBy = message.reason;
        patch(message.turn, { state: "refused", refusal: message.reason });
        cancelVoiceIfBlocked();
        return;
      case "control":
        /* The core carries out the command (a clip or a transition); here the question has ended with no spoken answer */
        clearReply(message.turn);
        patch(message.turn, { state: "handled", control: summarizeControl(message, { paceBefore, paceAfter }, () => place) });
        return;
      case "heard":
        /* The speech text becomes the student's question in the conversation; and the worker is alive, so the reply timeout starts afresh */
        patch(message.turn, { text: message.text });
        if (turns.find((t) => t.turn === message.turn)?.state === "waiting") startReplyTimer(message.turn);
        return;
    }
  };

  const onStage = (raw: unknown) => {
    const message = contract.stage(raw);
    if (message) session.liveOp(message);
  };

  const offTutor = link.onTutor(onTutor);
  const offStage = link.onStage(onStage);
  const offEvents = session.onEvent((event) => {
    if (event.type !== "ask" && event.type !== "stage") return;
    /* The discussion ended (continue or a jump) with a spoken question open: the core cancelled it, so the mic is stopped here */
    if (event.type === "ask" && event.message.type === "cancel" && voiceTurn === event.message.turn) endVoice(IDLE);
    let checked;
    try {
      checked = event.type === "ask" ? contract.ask(event.message) : contract.layout(event.message);
    } catch (error) {
      console.error("A message the core sent breaks the room contract", error);
      return;
    }
    /* The agent left or never came: nobody reads the cancel or the report */
    link.publish(event.type, checked).catch(() => undefined);
  });

  /* The discussion ending by any route: the conversation is cleared and the agent's voice is muted (an answer being spoken is not heard over the explanation);
     and the end of the session closes the link */
  let wasOpen = session.snapshot().discussion !== null;
  const offSnapshot = session.subscribe((snapshot: SessionSnapshot) => {
    const open = snapshot.discussion !== null;
    if (wasOpen && !open) {
      epoch += 1;
      link.setSilenced(true);
      ack.stop();
      clearReplies();
      turns = [];
      answers.clear();
      built.clear();
      publish();
    }
    wasOpen = open;
    if (snapshot.ended) link.close();
    /* The count reached the cap (`answer_started.left` is zero): the box is disabled, and a running spoken question is cancelled */
    if (blockedNow() !== lastBlocked) {
      cancelVoiceIfBlocked();
      publish();
    }
  });

  /* -- The spoken question (W6) ------------------------------------------------------------------------ */

  const setVoice = (next: VoiceState) => {
    voice = next;
    publish();
  };
  /** Ends the spoken question: invalidates its running preparation, stops the mic and sets the state */
  const endVoice = (next: VoiceState) => {
    voiceRun += 1;
    voiceTurn = null;
    clearTimeout(capTimer);
    link.releaseMic();
    if (voice !== next) setVoice(next);
  };
  const failureOf = (error: unknown): VoiceFailure => {
    if (error instanceof MicError || error instanceof TutorLinkError) return error.failure;
    console.error("The spoken question failed", error);
    return "unavailable";
  };
  const cancelMessage = (turn: number) => contract.ask({ type: "cancel", turn });

  /** Prepares the mic, then `open`, then opens it. `run` is invalidated if the student cancelled or the room dropped in the meantime. */
  const begin = async (run: number, open: ReturnType<RoomContract["ask"]>) => {
    const turn = open.turn;
    try {
      if (!(await link.prepareMic()) || run !== voiceRun) return;
      openAttempted = true;
      await link.publish("ask", open);
      if (run !== voiceRun) {
        /* Cancelled with `open` on its way: a `cancel` after it closes the worker's window */
        link.publish("ask", cancelMessage(turn)).catch(() => undefined);
        return;
      }
      await link.setMicLive(true);
      if (run !== voiceRun) return;
      setVoice({ phase: "listening" });
      capTimer = setTimeout(() => {
        if (run === voiceRun) sendVoice();
      }, listenCapMs);
    } catch (error) {
      if (run !== voiceRun || disposed) return;
      const failure = failureOf(error);
      const sent = openAttempted;
      endVoice({ phase: "failed", failure });
      const cancel = session.cancel();
      if (cancel && sent) link.publish("ask", contract.ask(cancel)).catch(() => undefined);
    }
  };

  const listen = () => {
    if (voice.phase === "getting-ready" || voice.phase === "listening" || blockedNow()) return;
    const open = session.open();
    if (!open) {
      setVoice({ phase: "failed", failure: "not-ready" });
      return;
    }
    /* The press of «اسأل» (Ask): the running answer is muted now (the worker cuts it at `open`) and the mute is not lifted before the question is acknowledged;
       and an earlier acknowledgement still playing stops */
    link.setSilenced(true);
    ack.stop();
    epoch += 1;
    let checked;
    try {
      checked = contract.ask(open);
    } catch (error) {
      console.error("The spoken question breaks the room contract", error);
      session.cancel();
      setVoice({ phase: "failed", failure: "unavailable" });
      return;
    }
    const run = ++voiceRun;
    voiceTurn = open.turn;
    openAttempted = false;
    setVoice({ phase: "getting-ready" });
    void begin(run, checked);
  };

  function sendVoice(): boolean {
    if (voice.phase !== "listening") return false;
    const message = session.send();
    if (!message) {
      endVoice({ phase: "failed", failure: "unavailable" });
      return false;
    }
    acknowledge();
    const { turn } = message;
    const chip = message.chip ?? null;
    let checked;
    try {
      checked = contract.ask(message);
    } catch (error) {
      console.error("The spoken question breaks the room contract", error);
      endVoice(IDLE);
      turns = [...turns, blank(turn, "", chip, { spoken: true, state: "failed", failure: "unavailable", retryable: false })];
      publish();
      return true;
    }
    /* This question's own mic: a newer question may start before publishing finishes, so its mic is not withdrawn in place of this one */
    const mine = link.micHandle();
    const held = link.setMicLive(false);
    voiceRun += 1;
    voiceTurn = null;
    clearTimeout(capTimer);
    turns = [...turns, blank(turn, "", chip, { spoken: true, retryable: false })];
    voice = IDLE;
    publish();
    /* The worker waits for the mic to have been closed before `send` reaches it (it reads only what is in flight for 150 ms) */
    void held
      .then(() => link.publish("ask", checked))
      .then(
        () => {
          if (!disposed) startReplyTimer(turn);
        },
        (error: unknown) => {
          if (!disposed) patch(turn, { state: "failed", failure: error instanceof TutorLinkError ? error.failure : "unavailable" });
        },
      )
      .finally(() => {
        if (mine) link.releaseMic(mine);
      });
    return true;
  }

  /* The cap was reached while the student was preparing the mic or listening: their question will not be answered, so it is cancelled instead of sent */
  function cancelVoiceIfBlocked() {
    if (blockedNow()) cancelVoice();
  }

  const cancelVoice = () => {
    if (voice.phase !== "getting-ready" && voice.phase !== "listening") return;
    const sent = openAttempted;
    endVoice(IDLE);
    const cancel = session.cancel();
    if (cancel && sent) link.publish("ask", contract.ask(cancel)).catch(() => undefined);
  };

  /* The tutor is gone: no `answer_ended`, `answer_started` or other reply will come from this room */
  const offGone = link.onGone(() => {
    session.tutorGone();
    for (const [answer, turn] of answers) {
      if (turns.find((t) => t.turn === turn)?.state === "answering") patch(turn, { state: "answered", interrupted: true });
      answers.delete(answer);
    }
    for (const turn of [...replyTimers.keys()]) {
      clearReply(turn);
      patch(turn, { state: "failed", failure: "unavailable" });
    }
  });

  /* The room dropped while the mic was live (the agent left or the connection dropped): the capture was stopped in the link, and the student is told */
  const offMicLost = link.onMicLost(() => {
    if (voice.phase !== "listening") return;
    endVoice({ phase: "failed", failure: "unavailable" });
    session.cancel();
  });

  /* Retry: the same built message and the same question; no second `session.send` (it would duplicate the question in the core's history) and no acknowledgement */
  const retry = (turn: number) => {
    const message = built.get(turn);
    const t = turns.find((x) => x.turn === turn);
    if (!message || !t || (t.state !== "failed" && !(t.state === "refused" && t.refusal === "unavailable"))) return false;
    link.setSilenced(false);
    patch(turn, { state: "waiting", failure: null, refusal: null });
    void post(message, turn);
    return true;
  };

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    focus() {
      /* The cap: no discussion is opened for a question that will not be answered (the box is disabled already) */
      if (blockedNow()) return;
      if (voice.phase === "failed") setVoice(IDLE);
      if (!session.ask()) return;
      link.ensure().catch(() => undefined);
    },
    typing() {
      if (voice.phase === "failed") setVoice(IDLE);
      session.noteInput();
    },
    removeChip: () => session.removeChip(),
    send(text) {
      /* Between listening and the spoken send there is no text: sending is by the spoken button */
      if (voice.phase === "getting-ready" || voice.phase === "listening" || blockedNow()) return false;
      if (voice.phase === "failed") setVoice(IDLE);
      const words = text.trim();
      const question = words || (session.snapshot().chip ? explainThis[lang] : "");
      /* The core throws `QuestionTooLongError` past the limit; the box never holds more (`capQuestion`), so this only keeps a throw out of the press */
      if (!question || Array.from(question).length > QUESTION_MAX_CHARS) return false;
      return ask(question);
    },
    listen,
    sendVoice,
    cancelVoice,
    retry,
    dispose() {
      disposed = true;
      clearTimeout(capTimer);
      link.releaseMic();
      offMicLost();
      offGone();
      clearReplies();
      offTutor();
      offStage();
      offEvents();
      offSnapshot();
      ack.stop();
      listeners.clear();
    },
  };
}

function blank(turn: number, text: string, chip: Chip | null, over: Partial<ChatTurn> = {}): ChatTurn {
  return { turn, text, spoken: false, chip, state: "waiting", answer: null, interrupted: false, refusal: null, failure: null, control: null, retryable: true, ...over };
}
