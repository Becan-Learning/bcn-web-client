import type { Lang, Session, SessionSnapshot } from "@becan/player";
import type { Chip, Refused } from "@becan/stage";
import type { AckPlayer } from "./ack-clip";
import type { RoomContract } from "./room-contract";
import type { LinkFailure, TutorLink } from "./tutor-link";
import { TutorLinkError } from "./tutor-link";

/* «اسأل» بالكتابة (W4): ما بين صندوق الكتابة ونواة الجلسة ورابط المدرّس. إطار فقط بلا React، فيُختبر بنواة ورابط مزيّفين.

   - `focus()` — نيّة الطالب: النواة توقف الشرح وتفتح نقاشًا (ADR 0009) ونطلب الوكيل. النقر على المسرح وحده لا يصل إلى هنا.
   - `send(text)` — يشغَّل الإقرار فورًا، ثم تنشر الرسالة التي تبنيها النواة (`session.send`) على الموضوع `ask` بعد التحقق
     من عقد الغرفة، وبعد وصول الوكيل (يستدعيه الإرسال إن لم يكن حاضرًا: خمل بعد 60 ثانية أو لم يُركَّز الصندوق قط).
     شريحة بلا كلمات تسأل «اشرح لي هذا» بلغة الحصة.
   - الوارد: `tutor` إلى `session.tutor()` و`stage` إلى `session.liveOp()`، وما تصدره النواة بنفسها (إلغاء سؤال مسموع، تقرير
     التخطيط) يُنشر على موضوعه.
   - المحادثة التي يعرضها الصندوق (سؤال، نصّ الإجابة، علامة المقاطعة، الرفض) تحفظها هذه الوحدة لنقاش واحد؛ بانتهاء النقاش
     (كمّل، قفزة، نهاية الحصة) تُفرَّغ ويُكتم صوت الوكيل. */

export type TurnState = "waiting" | "answering" | "answered" | "handled" | "refused" | "failed";

export type ChatTurn = {
  turn: number;
  text: string;
  chip: Chip | null;
  state: TurnState;
  /** نصّ الإجابة كما سمعه الطالب (`answer_ended`) */
  answer: string | null;
  interrupted: boolean;
  refusal: Refused["reason"] | null;
  failure: LinkFailure | null;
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
  /** يعيد إرسال سؤال فشل وصوله، بالنص نفسه */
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
};

export function createAskFlow({ session, link, contract, ack, lang, explainThis }: AskFlowOptions): AskFlow {
  let turns: ChatTurn[] = [];
  let state: AskState = { turns };
  const listeners = new Set<() => void>();
  /** `answer_started` يربط معرّف الإجابة بالسؤال، و`answer_ended` لا يحمل غيره */
  const answers = new Map<string, number>();
  let disposed = false;

  const publish = () => {
    state = { turns };
    for (const listener of [...listeners]) listener();
  };
  const patch = (turn: number, change: Partial<ChatTurn>) => {
    if (!turns.some((t) => t.turn === turn)) return;
    turns = turns.map((t) => (t.turn === turn ? { ...t, ...change } : t));
    publish();
  };

  const post = async (message: ReturnType<RoomContract["ask"]>, turn: number) => {
    try {
      await link.ensure();
      await link.publish("ask", message);
    } catch (error) {
      const failure = error instanceof TutorLinkError ? error.failure : "unavailable";
      if (!(error instanceof TutorLinkError)) console.error("Sending the question failed", error);
      if (!disposed) patch(turn, { state: "failed", failure });
    }
  };

  const ask = (question: string) => {
    const message = session.send(question);
    if (!message) return false;
    /* الإقرار قبل أي شيء بعد قبول النواة، داخل ضغطة الطالب نفسها */
    ack.play();
    link.setSilenced(false);
    let checked;
    try {
      checked = contract.ask(message);
    } catch (error) {
      console.error("The question breaks the room contract", error);
      turns = [...turns, blank(message.turn, question, message.chip ?? null, { state: "failed", failure: "unavailable" })];
      publish();
      return true;
    }
    turns = [...turns, blank(message.turn, question, message.chip ?? null)];
    publish();
    void post(checked, message.turn);
    return true;
  };

  const onTutor = (raw: unknown) => {
    const message = contract.tutor(raw);
    if (!message) return;
    session.tutor(message);
    switch (message.type) {
      case "answer_started":
        answers.set(message.answer, message.turn);
        patch(message.turn, { state: "answering" });
        return;
      case "answer_ended": {
        const turn = answers.get(message.answer);
        if (turn !== undefined) patch(turn, { state: "answered", answer: message.text, interrupted: message.interrupted });
        return;
      }
      case "refused":
        patch(message.turn, { state: "refused", refusal: message.reason });
        return;
      case "control":
        /* الأمر تنفّذه النواة (W7)؛ هنا السؤال انتهى بلا إجابة منطوقة */
        patch(message.turn, { state: "handled" });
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
      link.setSilenced(true);
      ack.stop();
      turns = [];
      answers.clear();
      publish();
    }
    wasOpen = open;
    if (snapshot.ended) link.close();
  });

  const retry = (turn: number) => {
    const failed = turns.find((t) => t.turn === turn && t.state === "failed");
    if (!failed) return false;
    if (!ask(failed.text)) return false;
    turns = turns.filter((t) => t !== failed);
    publish();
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
      link.setSilenced(false);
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
  return { turn, text, chip, state: "waiting", answer: null, interrupted: false, refusal: null, failure: null, ...over };
}
