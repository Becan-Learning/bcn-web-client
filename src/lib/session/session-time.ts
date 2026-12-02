import type { Session, SessionEvent } from "@becan/player";
import { createSessionTimeClient, type EndReason, type SessionTimeClient } from "./session-time-client";

/* زمن الحصة على الجهاز (ADR 0013): النواة تعدّ الثواني والتطبيق ينقلها. نبضة كل 30 ثانية ما دامت
   شاشة الفصل مفتوحة، بجسم واحد هو `takeCountedSeconds()`، وردّ الخادم كلّه يُسلَّم إلى
   `reportHeartbeat`: النواة هي التي تقرّر ما يحدث لـ`grant_spent` و`superseded` و`closed`.
   وحين تنتهي الحصة — حدث `end` من النواة، أو خروج الطالب — تُرسَل نبضة أخيرة بما بقي ثم `POST …/end`.

   كل المكالمات في سلسلة واحدة بالترتيب: نبضة جارية لا تصل بعد `end` فتضيع ثوانيها. نبضة فاشلة لا توقف
   الشرح: ثوانيها تُحمَل إلى النبضة التالية (الخادم يسقف كل نبضة بالزمن المنقضي فعلًا، فلا يضيع شيء ولا يُخترع). */

export const HEARTBEAT_MS = 30_000;
/** أكبر جسم يقبله الخادم (`countedSeconds` من 0 إلى 86400): ما يُحمَل من نبضات فاشلة لا يتجاوزه فيُرفض كلّه */
export const MAX_COUNTED_SECONDS = 86_400;
/** أقصر فاصل بين نبضة وأخرى حين يُستعجَل الإرسال بإخفاء الصفحة (لا يتجاوز حدّ الخادم: 30 في الدقيقة) */
const FLUSH_GAP_MS = 5_000;

type Core = Pick<Session, "takeCountedSeconds" | "reportHeartbeat" | "snapshot">;

export type SessionTime = {
  /** يربط النواة الجارية؛ الدالة المعادة تفكّها وتحفظ ما عدّته من ثوانٍ لم تُرسل (إعادة إنشاء النواة أو الخروج) */
  bind(core: Core): () => void;
  /** أحداث النواة: `end` يُنهي الحصة؛ الباقي لا يعنيه */
  handleEvent(event: SessionEvent): void;
  /** خروج الطالب: نبضة أخيرة ثم `end` بـ`student`. لا أثر له إن انتهت الحصة. */
  leave(): void;
  /** يبدّل ما يُنادى عند 401 (يتبع الشاشة الحيّة) */
  setOnSignedOut(handler: () => void): void;
  /** يبدأ النبض (ويلغي خروجًا مؤجَّلًا من إلغاء تركيب مؤقّت، كوضع StrictMode) */
  start(): void;
  /** يوقف النبض ويؤجّل الخروج لدورة مقبلة: ترك الشاشة بلا زرّ خروج (رجوع المتصفح) هو خروج الطالب */
  release(): void;
  /** نبضة عاجلة بلا انتظار الموعد — لإخفاء الصفحة */
  flush(): void;
};

export function createSessionTime({
  sessionId,
  client = createSessionTimeClient(),
  intervalMs = HEARTBEAT_MS,
  onSignedOut,
}: {
  sessionId: string;
  client?: SessionTimeClient;
  intervalMs?: number;
  /** انتهت جلسة الدخول (401): لا يشفى بالتكرار، فيعود الطالب إلى الدخول */
  onSignedOut?: () => void;
}): SessionTime {
  let signedOut = onSignedOut;
  let core: Core | null = null;
  /** ثوانٍ عُدّت ولم تصل الخادم بعد (نبضة فشلت، أو نواة فُكّت) */
  let carry = 0;
  /** انتهت الحصة (أو غادرها الطالب): لا نبض بعد الآن */
  let over = false;
  let queued = false;
  let lastBeatAt = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let pendingLeave: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();

  const take = (from: Core | null) => {
    const seconds = Math.min(carry + (from?.takeCountedSeconds() ?? 0), MAX_COUNTED_SECONDS);
    carry = 0;
    return seconds;
  };

  const stopTimer = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };

  async function sendBeat(keepalive: boolean) {
    const from = core;
    if (over || !from) return;
    lastBeatAt = Date.now();
    const seconds = take(from);
    const result = await client.heartbeat(sessionId, seconds, { keepalive });
    if (result.kind === "failed") {
      carry = Math.min(carry + seconds, MAX_COUNTED_SECONDS);
      return;
    }
    if (over) return;
    if (result.kind === "signed-out") {
      /* لا يشفى بالتكرار ولا ينفع `end` بلا جلسة دخول */
      over = true;
      stopTimer();
      signedOut?.();
      return;
    }
    const current = core;
    if (!current) return;
    /* 404: الخادم لا يعرف الحصة، فهي مغلقة عنده؛ النواة تُوقَف كما لو قال `closed` */
    const reply = result.kind === "gone" ? { state: "closed" as const, secondsLeft: 0 } : result.reply;
    current.reportHeartbeat(reply);
    /* `superseded` و`closed` أوقفتا النواة: لا حصة بعد الآن ولا `end` يُرسل (الخادم أغلقها أصلًا). تُتبَّع هنا
       لا من `snapshot().ended`: النواة تضع `ended` لـ`time_up` و`idle` أيضًا، قبل أن تُصدر حدث `end`. */
    if (reply.state === "superseded" || reply.state === "closed") {
      over = true;
      stopTimer();
    }
  }

  function beat(keepalive = false) {
    if (over || queued || !core) return;
    queued = true;
    chain = chain
      .then(() => sendBeat(keepalive))
      .catch((error) => console.error("Heartbeat failed", error))
      .finally(() => { queued = false; });
  }

  function finish(reason: EndReason) {
    if (over) return;
    over = true;
    stopTimer();
    if (pendingLeave !== undefined) clearTimeout(pendingLeave);
    pendingLeave = undefined;
    const from = core;
    chain = chain
      .then(async () => {
        /* ما بقي من الثواني يُرسَل قبل `end`، وإلا ضاع آخر جزء من النبضة (توثيق النواة) */
        await client.heartbeat(sessionId, take(from), { keepalive: true });
        await client.end(sessionId, reason);
      })
      .catch((error) => console.error("Ending the session failed", error));
  }

  return {
    bind(next) {
      core = next;
      return () => {
        carry += next.takeCountedSeconds();
        if (core === next) core = null;
      };
    },
    handleEvent(event) {
      if (event.type === "end") finish(event.reason);
    },
    leave: () => finish("student"),
    setOnSignedOut(handler) {
      signedOut = handler;
    },
    start() {
      if (pendingLeave !== undefined) clearTimeout(pendingLeave);
      pendingLeave = undefined;
      if (over || timer !== undefined) return;
      timer = setInterval(() => beat(), intervalMs);
    },
    release() {
      stopTimer();
      if (over || pendingLeave !== undefined) return;
      pendingLeave = setTimeout(() => finish("student"), 0);
    },
    flush() {
      if (Date.now() - lastBeatAt < FLUSH_GAP_MS) return;
      beat(true);
    },
  };
}
