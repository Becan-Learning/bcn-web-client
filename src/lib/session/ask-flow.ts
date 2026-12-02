import type { Lang, Pace, Session, SessionSnapshot } from "@becan/player";
import type { Chip, Control, Refused } from "@becan/stage";
import type { AckPlayer } from "./ack-clip";
import type { RoomContract } from "./room-contract";
import type { LinkFailure, TutorLink } from "./tutor-link";
import { TutorLinkError } from "./tutor-link";

/* «اسأل» بالكتابة (W4): ما بين صندوق الكتابة ونواة الجلسة ورابط المدرّس. إطار فقط بلا React، فيُختبر بنواة ورابط مزيّفين.

   - `focus()` — نيّة الطالب: النواة توقف الشرح وتفتح نقاشًا (ADR 0009) ونطلب الوكيل. النقر على المسرح وحده لا يصل إلى هنا.
   - `send(text)` — يشغَّل الإقرار فورًا (وصوت الوكيل مكتوم حتى ينتهي فلا يتداخلان)، ثم تنشر الرسالة التي تبنيها النواة
     (`session.send`) على الموضوع `ask` بعد التحقق من عقد الغرفة، وبعد وصول الوكيل (يستدعيه الإرسال إن لم يكن حاضرًا: خمل
     بعد 60 ثانية أو لم يُركَّز الصندوق قط). سؤال بلا ردّ (`answer_started` أو `refused` أو `control`) خلال 20 ثانية يُعلَّم
     فاشلًا بزرّ إعادة. الإعادة تنشر الرسالة نفسها (السؤال نفسه) ولا تستدعي `session.send` ثانية ولا تعيد الإقرار.
     شريحة بلا كلمات تسأل «اشرح لي هذا» بلغة الحصة.
   - الوارد: `tutor` إلى `session.tutor()` و`stage` إلى `session.liveOp()`، وما تصدره النواة بنفسها (إلغاء سؤال مسموع، تقرير
     التخطيط) يُنشر على موضوعه.
   - المحادثة التي يعرضها الصندوق (سؤال، نصّ الإجابة، علامة المقاطعة، الرفض) تحفظها هذه الوحدة لنقاش واحد؛ بانتهاء النقاش
     (كمّل، قفزة، نهاية الحصة) تُفرَّغ ويُكتم صوت الوكيل. */

export type TurnState = "waiting" | "answering" | "answered" | "handled" | "refused" | "failed";

export type TurnFailure = LinkFailure | "no-reply";

/** ما فعله أمر الباب الأمامي (W7)، كما يُقال للطالب في المحادثة. القفزة لا تحمل غير الهدف: العنوان يحلّه العارض. */
export type ControlSummary =
  | { action: "jump"; lesson: string; topic: string | null }
  | { action: "repeat_topic" }
  | { action: "resume" }
  | { action: "pause" }
  /** `edge`: الوتيرة المطلوبة هي وتيرة الجلسة أصلًا وهي أقصى التفصيل (`most`) أو أوجز وتيرة (`least`) — كما تختار النواة مقطعها */
  | { action: "set_pace"; pace: Pace; edge: "most" | "least" | null }
  | { action: "end_session" }
  | { action: "unsupported"; what: "speed" | "language" | "other" };

/** `paceBefore`: وتيرة الجلسة قبل أن تنفّذ النواة الأمر */
export function summarizeControl(control: Control, paceBefore: Pace): ControlSummary {
  switch (control.action) {
    case "jump":
      return { action: "jump", lesson: control.target.lesson, topic: control.target.topic ?? null };
    case "set_pace": {
      const same = control.pace === paceBefore;
      return { action: "set_pace", pace: control.pace, edge: same && control.pace === "detailed" ? "most" : same && control.pace === "revision" ? "least" : null };
    }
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
  text: string;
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

export type AskState = { turns: ChatTurn[] };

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
  /** أطول انتظار لأول ردّ من الوكيل بعد النشر (افتراضيًا 20 ثانية) */
  replyTimeoutMs?: number;
};

export function createAskFlow({ session, link, contract, ack, lang, explainThis, replyTimeoutMs = 20_000 }: AskFlowOptions): AskFlow {
  let turns: ChatTurn[] = [];
  let state: AskState = { turns };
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
    state = { turns };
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

  const post = async (message: ReturnType<RoomContract["ask"]>, turn: number) => {
    try {
      /* متزامن حتى هنا (نحن داخل ضغطة الطالب): الصوت يُفتح في `ensure()` قبل أي انتظار */
      await link.ensure();
      await link.publish("ask", message);
      if (disposed) return;
      clearReply(turn);
      replyTimers.set(turn, setTimeout(() => {
        replyTimers.delete(turn);
        const t = turns.find((x) => x.turn === turn);
        if (t && t.state === "waiting") patch(turn, { state: "failed", failure: "no-reply" });
      }, replyTimeoutMs));
    } catch (error) {
      const failure = error instanceof TutorLinkError ? error.failure : "unavailable";
      if (!(error instanceof TutorLinkError)) console.error("Sending the question failed", error);
      if (!disposed) patch(turn, { state: "failed", failure });
    }
  };

  const ask = (question: string) => {
    const message = session.send(question);
    if (!message) return false;
    /* الإقرار قبل أي شيء بعد قبول النواة، داخل ضغطة الطالب نفسها؛ وصوت الوكيل مكتوم حتى ينتهي كي لا يتداخلا،
       ثم يُرفع الكتم إلا إن انتهى النقاش في الأثناء */
    link.setSilenced(true);
    const mine = epoch;
    void ack.play().then(() => {
      if (!disposed && epoch === mine) link.setSilenced(false);
    });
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
    const paceBefore = session.snapshot().pace;
    session.tutor(message);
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
        patch(message.turn, { state: "refused", refusal: message.reason });
        return;
      case "control":
        /* الأمر تنفّذه النواة (clip أو انتقال)؛ هنا السؤال انتهى بلا إجابة منطوقة */
        clearReply(message.turn);
        patch(message.turn, { state: "handled", control: summarizeControl(message, paceBefore) });
        return;
      case "heard":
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
      if (!session.ask()) return;
      link.ensure().catch(() => undefined);
    },
    typing: () => session.noteInput(),
    removeChip: () => session.removeChip(),
    send(text) {
      const words = text.trim();
      const question = words || (session.snapshot().chip ? explainThis[lang] : "");
      if (!question) return false;
      return ask(question);
    },
    retry,
    dispose() {
      disposed = true;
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
  return { turn, text, chip, state: "waiting", answer: null, interrupted: false, refusal: null, failure: null, control: null, retryable: true, ...over };
}
