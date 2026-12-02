import type { Lang, Pace, Session, SessionSnapshot } from "@becan/player";
import type { Chip, Control, Refused } from "@becan/stage";
import type { AckPlayer } from "./ack-clip";
import type { RoomContract } from "./room-contract";
import type { LinkFailure, TutorLink } from "./tutor-link";
import { TutorLinkError } from "./tutor-link";
import { MicError, type MicFailure } from "./tutor-room";

/* «اسأل» بالكتابة (W4) وبالصوت (W6): ما بين صندوق الكتابة ونواة الجلسة ورابط المدرّس. إطار فقط بلا React، فيُختبر بنواة ورابط مزيّفين.

   - `focus()` — نيّة الطالب: النواة توقف الشرح وتفتح نقاشًا (ADR 0009) ونطلب الوكيل. النقر على المسرح وحده لا يصل إلى هنا.
   - `send(text)` — يشغَّل الإقرار فورًا (وصوت الوكيل مكتوم حتى ينتهي فلا يتداخلان)، ثم تنشر الرسالة التي تبنيها النواة
     (`session.send`) على الموضوع `ask` بعد التحقق من عقد الغرفة، وبعد وصول الوكيل (يستدعيه الإرسال إن لم يكن حاضرًا: خمل
     بعد 60 ثانية أو لم يُركَّز الصندوق قط). سؤال بلا ردّ (`answer_started` أو `refused` أو `control`) خلال 20 ثانية يُعلَّم
     فاشلًا بزرّ إعادة. الإعادة تنشر الرسالة نفسها (السؤال نفسه) ولا تستدعي `session.send` ثانية ولا تعيد الإقرار.
     شريحة بلا كلمات تسأل «اشرح لي هذا» بلغة الحصة.
   - `listen()` — اسأل بالصوت (W6): النواة توقف الشرح وتفتح السؤال (`session.open()`)، ويُكتم صوت الوكيل في الحال (العامل
     يقطع إجابته عند `open`؛ ما رُسم يبقى)، ثم `prepareMic()` (الإذن والمدرّس معًا) وتنشر `open` ثم يُفتح المايك. **المايك حيّ
     بين `open` و`send` أو `cancel` فقط.** `sendVoice()` يكتم المايك، يشغّل الإقرار، وينشر `send` بلا نص (النواة تبنيه) ثم يوقف
     الالتقاط؛ `cancelVoice()` يوقفه وينشر `cancel`. الكلام بلا نصّ حتى يصل `heard` فيظهر نصّه سؤالًا للطالب. لا إعادة
     لسؤال منطوق (العامل رمى تسجيله): يضغط الطالب «اسأل» ثانية. سقف الطول 110 ثوانٍ فيُرسل وحده (العامل يحتفظ بـ120).
   - الوارد: `tutor` إلى `session.tutor()` و`stage` إلى `session.liveOp()`، وما تصدره النواة بنفسها (إلغاء سؤال مسموع، تقرير
     التخطيط) يُنشر على موضوعه.
   - السقف (W8): `blocked` في الحالة. من `liveAnswersLeft === 0` في لقطة النواة (تحدّثه `answer_started.left` ورفض
     `live_answers_used_up`) أو من رفض `grant_spent`/`session_closed` (يبقى لآخر الحصة). عندها `focus` و`send` و`listen` لا
     تفعل شيئًا، وسؤال منطوق جارٍ يُلغى؛ والمحادثة الجارية وزرّ «كمّل» وبقية الشاشة كما هي.
   - المحادثة التي يعرضها الصندوق (سؤال، نصّ الإجابة، علامة المقاطعة، الرفض) تحفظها هذه الوحدة لنقاش واحد؛ بانتهاء النقاش
     (كمّل، قفزة، نهاية الحصة) تُفرَّغ ويُكتم صوت الوكيل. */

export type TurnState = "waiting" | "answering" | "answered" | "handled" | "refused" | "failed";

export type TurnFailure = LinkFailure | "no-reply";

/** ما فعله أمر الباب الأمامي (W7)، كما يُقال للطالب في المحادثة. يُحفظ كاملًا لحظة وصول الأمر (عنوان القفزة ومصير الوتيرة)
    فلا يتغيّر سطرٌ قديم بما يأتي بعده من تنقّل. */
export type ControlSummary =
  /** `place`: عنوان الهدف بلغة الشرح كما كان عند وصول الأمر، أو null إن لم يُعرف */
  | { action: "jump"; place: string | null }
  | { action: "repeat_topic" }
  | { action: "resume" }
  | { action: "pause" }
  /** `unchanged`: وتيرة الجلسة بعد الأمر هي التي قبله (طُلبت الوتيرة التي هي عليها أصلًا) */
  | { action: "set_pace"; pace: Pace; unchanged: boolean }
  | { action: "end_session" }
  | { action: "unsupported"; what: "speed" | "language" | "other" };

/** `paceBefore`: وتيرة الجلسة قبل أن تنفّذ النواة الأمر؛ `place`: يحلّ عنوان هدف القفزة. الوتيرة تُقرأ مما فعلته النواة
    (`paceAfter`) لا من قاعدة تكرّر قاعدتها. */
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
  /** ما كتبه الطالب، أو نصّ كلامه (`heard`)؛ فارغ لسؤال منطوق لم يصل نصّه بعد */
  text: string;
  /** سؤال منطوق */
  spoken: boolean;
  chip: Chip | null;
  state: TurnState;
  /** نصّ الإجابة كما سمعه الطالب (`answer_ended`) */
  answer: string | null;
  interrupted: boolean;
  refusal: Refused["reason"] | null;
  failure: TurnFailure | null;
  /** أمر نفّذه المدرّس بدل أن يجيب (`control`)؛ السؤال حينها بلا إجابة منطوقة */
  control: ControlSummary | null;
  /** عندنا الرسالة المبنية لإعادة نشرها (ما خالف العقد لا رسالة له) */
  retryable: boolean;
};

/** `not-ready`: النواة لا تقبل السؤال الآن (قبل التحية) */
export type VoiceFailure = MicFailure | LinkFailure | "not-ready";

/** السؤال المنطوق: `getting-ready` (الإذن والمدرّس، المايك مكتوم) ثم `listening` (المايك حيّ) */
export type VoiceState =
  | { phase: "idle" }
  | { phase: "getting-ready" }
  | { phase: "listening" }
  | { phase: "failed"; failure: VoiceFailure };

/** لماذا لا سؤال بعد الآن (W8): سقف الإجابات الحيّة (من العدّ أو من رفض العامل)، أو رفض العامل لوقت الحصة (`grant_spent`) أو
    لإغلاقها (`session_closed`). نهاية الحصة نفسها تعرضها W3 من النبضة؛ هنا يُعطَّل السؤال وحده ولا تُنهى الحصة. */
export type AskBlock = Exclude<Refused["reason"], "unavailable">;

export type AskState = { turns: ChatTurn[]; voice: VoiceState; blocked: AskBlock | null };

export type AskFlow = {
  state(): AskState;
  subscribe(listener: () => void): () => void;
  /** نيّة: تركيز صندوق الكتابة. يوقف الشرح ويفتح نقاشًا ويطلب الوكيل. */
  focus(): void;
  /** ينزع الشريحة من السؤال الذي يُكتب */
  removeChip(): boolean;
  /** الطالب يكتب: النواة تعدّه نشاطًا (الخمول لا يُنهي حصة فيها كتابة) */
  typing(): void;
  /** يرسل سؤالًا (أو الشريحة وحدها). false إن لم يكن ما يُرسل أو لم تقبل النواة. */
  send(text: string): boolean;
  /** اسأل بالصوت: يوقف الشرح ويفتح المايك للسؤال. لا شيء إن كان سؤال منطوق جاريًا. */
  listen(): void;
  /** أرسل السؤال المنطوق: يكتم المايك ويشغّل الإقرار وينشر `send`. false إن لم يكن المايك حيًّا. */
  sendVoice(): boolean;
  /** ألغِ السؤال المنطوق (في التجهيز أو الإصغاء): يوقف المايك وينشر `cancel` */
  cancelVoice(): void;
  /** يعيد نشر الرسالة نفسها لسؤال فشل وصوله أو بلا ردّ، أو رُفض بـ`unavailable` */
  retry(turn: number): boolean;
  dispose(): void;
};

export type AskFlowOptions = {
  session: Session;
  link: TutorLink;
  contract: RoomContract;
  ack: AckPlayer;
  lang: Lang;
  /** سؤال الشريحة بلا كلمات، بلغة الحصة */
  explainThis: Record<Lang, string>;
  /** عنوان الدرس أو الموضوع الذي تقفز إليه القفزة، بلغة الشرح (للسطر الذي يُقال في المحادثة)؛ null إن لم يُعرف */
  placeOf?: (lesson: string, topic: string | null) => string | null;
  /** أطول انتظار لأول ردّ من الوكيل بعد النشر (افتراضيًا 20 ثانية) */
  replyTimeoutMs?: number;
  /** أطول إصغاء قبل أن يُرسل السؤال المنطوق وحده (افتراضيًا 110 ثوانٍ) */
  listenCapMs?: number;
};

const IDLE: VoiceState = { phase: "idle" };

export function createAskFlow({ session, link, contract, ack, lang, explainThis, placeOf, replyTimeoutMs = 20_000, listenCapMs = 110_000 }: AskFlowOptions): AskFlow {
  let turns: ChatTurn[] = [];
  let voice: VoiceState = IDLE;
  /** يزيد مع كل بدء أو إنهاء لسؤال منطوق: ما تأخّر من تجهيز قديم لا يفتح المايك */
  let voiceRun = 0;
  let voiceTurn: number | null = null;
  /** نُشر `open` للدور الجاري أو بدأ نشره: وإلا فلا عامل يحتاج `cancel` */
  let openAttempted = false;
  let capTimer: ReturnType<typeof setTimeout> | undefined;
  /** رفض العامل لوقت الحصة أو إغلاقها: لا سؤال بعده */
  let refusedBy: Exclude<AskBlock, "live_answers_used_up"> | null = null;
  const blockedNow = (): AskBlock | null => refusedBy ?? (session.snapshot().liveAnswersLeft === 0 ? "live_answers_used_up" : null);
  let lastBlocked = blockedNow();
  let state: AskState = { turns, voice, blocked: lastBlocked };
  const listeners = new Set<() => void>();
  /** `answer_started` يربط معرّف الإجابة بالسؤال، و`answer_ended` لا يحمل غيره */
  const answers = new Map<string, number>();
  let disposed = false;
  /** الرسائل المبنية بحسب السؤال، للإعادة */
  const built = new Map<number, ReturnType<RoomContract["ask"]>>();
  const replyTimers = new Map<number, ReturnType<typeof setTimeout>>();
  /** يزيد كلما انتهى نقاش: ما بدأ في نقاش سابق لا يعيد الصوت */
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
      /* متزامن حتى هنا (نحن داخل ضغطة الطالب): الصوت يُفتح في `ensure()` قبل أي انتظار */
      await link.ensure();
      await link.publish("ask", message);
      if (!disposed) startReplyTimer(turn);
    } catch (error) {
      const failure = error instanceof TutorLinkError ? error.failure : "unavailable";
      if (!(error instanceof TutorLinkError)) console.error("Sending the question failed", error);
      if (!disposed) patch(turn, { state: "failed", failure });
    }
  };

  /** الإقرار فورًا في ضغطة الإرسال، وصوت الوكيل مكتوم حتى ينتهي كي لا يتداخلا، ثم يُرفع الكتم إلا إن انتهى النقاش
      أو بدأ سؤال منطوق جديد في الأثناء */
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
    /* الإقرار قبل أي شيء بعد قبول النواة، داخل ضغطة الطالب نفسها */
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
    /* ما يُقال في السطر يُحسب قبل أن تتحرّك النواة (عنوان الهدف من اللقطة قبل القفزة، والوتيرة قبل الأمر وبعده) */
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
        /* الأمر تنفّذه النواة (clip أو انتقال)؛ هنا السؤال انتهى بلا إجابة منطوقة */
        clearReply(message.turn);
        patch(message.turn, { state: "handled", control: summarizeControl(message, { paceBefore, paceAfter }, () => place) });
        return;
      case "heard":
        /* نصّ الكلام يصير سؤال الطالب في المحادثة؛ والعامل حيّ فتبدأ مهلة الردّ من جديد */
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
    /* النقاش انتهى (كمّل أو قفزة) وسؤال منطوق مفتوح: النواة ألغته، فالمايك يُوقف هنا */
    if (event.type === "ask" && event.message.type === "cancel" && voiceTurn === event.message.turn) endVoice(IDLE);
    let checked;
    try {
      checked = event.type === "ask" ? contract.ask(event.message) : contract.layout(event.message);
    } catch (error) {
      console.error("A message the core sent breaks the room contract", error);
      return;
    }
    /* الوكيل غادر أو لم يأتِ: لا أحد يقرأ الإلغاء ولا التقرير */
    link.publish(event.type, checked).catch(() => undefined);
  });

  /* انتهاء النقاش بأي طريق: المحادثة تُفرَّغ ويُكتم صوت الوكيل (إجابة قيد النطق لا تُسمع فوق الشرح)؛
     وانتهاء الحصة يغلق الرابط */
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
    /* السقف بلغه العدّ (`answer_started.left` صفر): الصندوق يُعطَّل، وسؤال منطوق جارٍ يُلغى */
    if (blockedNow() !== lastBlocked) {
      cancelVoiceIfBlocked();
      publish();
    }
  });

  /* -- السؤال المنطوق (W6) ------------------------------------------------------------------------------ */

  const setVoice = (next: VoiceState) => {
    voice = next;
    publish();
  };
  /** ينهي السؤال المنطوق: يبطل تجهيزه الجاري ويوقف المايك ويضبط الحالة */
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

  /** تجهيز المايك ثم `open` ثم فتحه. `run` يبطل إن ألغى الطالب أو سقطت الغرفة في الأثناء. */
  const begin = async (run: number, open: ReturnType<RoomContract["ask"]>) => {
    const turn = open.turn;
    try {
      if (!(await link.prepareMic()) || run !== voiceRun) return;
      openAttempted = true;
      await link.publish("ask", open);
      if (run !== voiceRun) {
        /* أُلغي والـ`open` في الطريق: `cancel` بعده يغلق نافذة العامل */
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
    /* ضغطة «اسأل»: الإجابة الجارية تُكتم الآن (العامل يقطعها عند `open`) ولا يُرفع الكتم قبل إقرار السؤال؛
       وإقرار سابق قيد التشغيل يتوقف */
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
    /* مايك هذا السؤال بعينه: سؤال أحدث قد يبدأ قبل أن ينتهي النشر فلا يُسحب مايكه بدلًا من هذا */
    const mine = link.micHandle();
    const held = link.setMicLive(false);
    voiceRun += 1;
    voiceTurn = null;
    clearTimeout(capTimer);
    turns = [...turns, blank(turn, "", chip, { spoken: true, retryable: false })];
    voice = IDLE;
    publish();
    /* العامل ينتظر أن يكون المايك قد أُغلق قبل أن يصله `send` (يقرأ ما في الطريق 150 ميلي ثانية فقط) */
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

  /* بلغ السقف والطالب في تجهيز المايك أو الإصغاء: سؤاله لن يُجاب، فيُلغى بدل أن يُرسل */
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

  /* الغرفة سقطت والمايك حيّ (غادر الوكيل أو انقطع الاتصال): الالتقاط أُوقف في الرابط، والطالب يُقال له */
  const offMicLost = link.onMicLost(() => {
    if (voice.phase !== "listening") return;
    endVoice({ phase: "failed", failure: "unavailable" });
    session.cancel();
  });

  /* الإعادة: الرسالة المبنية نفسها والسؤال نفسه؛ لا `session.send` ثانية (يكرّر السؤال في تاريخ النواة) ولا إقرار */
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
      /* السقف: لا نقاش يُفتح لسؤال لن يُجاب (الصندوق معطَّل أصلًا) */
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
      /* بين الإصغاء والإرسال المنطوق لا نصّ: الإرسال بالزرّ المنطوق */
      if (voice.phase === "getting-ready" || voice.phase === "listening" || blockedNow()) return false;
      if (voice.phase === "failed") setVoice(IDLE);
      const words = text.trim();
      const question = words || (session.snapshot().chip ? explainThis[lang] : "");
      if (!question) return false;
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
