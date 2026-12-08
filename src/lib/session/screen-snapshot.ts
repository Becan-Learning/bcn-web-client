import type { SessionSnapshot } from "@becan/player";

/* لقطة الجلسة كما تحتاجها الشاشة. النواة تُصدر لقطة جديدة مع كل إطار ما دام الصوت يُسمع (موضع ساعة الصوت)، والشاشة لا يتغيّر
   فيها شيء بالموضع إلا خطّ التقدّم (يُرسم خارج React من `ProgressFeed`) وبلوغ آخر المقطع (`isPausable`). فلا يُعاد رسم الشاشة
   إلا حين يتغيّر ما يُرى، وخطّ التقدّم وحده يتبع كل إطار. */

/** قبل نهاية المقطع بهذا القدر يُعدّ منتهيًا: لا شيء يُوقَف بعده */
const END_MS = 50;

/** هل يُسمع الآن صوتٌ من النواة؟ مقطع عام يلعب فوق المسرح (تأكيد وتيرة أو «لا أقدر») صوتٌ مسموع. النواة (0.5.1) تُبقي `playing`
    صحيحًا حين كان المحجوز تحته يُشغَّل، لكن حين كان موقوفًا (وقّفه الطالب، أو تحية تنتظر، أو شاشة نهاية) يبقى `playing` كاذبًا
    والمقطع يُسمع: فالشرط `generic` باقٍ كي يقول الزرّ «وقّف» لا «شغّل»، وضغطه يقطع المقطع ويبقي الشرح موقوفًا. */
export function isSpeaking(snapshot: SessionSnapshot): boolean {
  const p = snapshot.playback;
  return p !== null && (p.playing || p.generic !== null);
}

/** هل الصوت يُشغَّل الآن أو أُوقف في منتصف مقطع؟ بعد انتهاء المقطع وانتظار الزرّ لا شيء يُوقَف. */
export function isPausable(snapshot: SessionSnapshot): boolean {
  const p = snapshot.playback;
  if (!p?.clip || snapshot.loading || p.checkpoint?.awaiting) return false;
  if (p.generic !== null) return true;
  return p.playing || p.positionMs < p.durationMs - END_MS;
}

/** ما يُقال عن الشرح: `idle` بلا نصّ (انتظار زرّ)، و`live` الشرح الصوتي، و`paused` وقّفه الطالب،
    و`question` سؤال الفهم ينتظر إجابة، و`connecting` تجهيز، و`cut` تعذّر المتابعة. */
export type Phase = "idle" | "connecting" | "live" | "paused" | "question" | "cut";

/** حالة الشرح للشريط العلوي والأزرار، من اللقطة وحدها */
export function phaseOf(snapshot: SessionSnapshot | null): Phase {
  if (!snapshot) return "connecting";
  const p = snapshot.playback;
  if (snapshot.error) return "cut";
  if (snapshot.loading) return "connecting";
  if (p?.checkpoint?.awaiting) return "question";
  if (p && isSpeaking(snapshot)) return "live";
  if (isPausable(snapshot)) return "paused";
  return "idle";
}

/** موضعٌ في الفصل بمفتاح نصّي واحد (`درس/موضوع`): مواضع الفهرس، والموضع الذي رُفضت منه قفزة */
export function placeKey(lesson: string | null | undefined, topic: string | null | undefined): string {
  return `${lesson}/${topic}`;
}

/** انتهت الحصة (وقت أو خمول أو غيرهما): الخروج يترك الشاشة بلا تأكيد، والنواة ترفض كل أمر */
export function isOver(snapshot: SessionSnapshot | null): boolean {
  return snapshot !== null && (snapshot.ended !== null || snapshot.phase === "time-up");
}

/** يُتنقَّل في الفصل (الفهرس، «اشرح السلايد»): لقطة بلا انقطاع والحصة جارية */
export function isNavigable(snapshot: SessionSnapshot | null): boolean {
  return snapshot !== null && !snapshot.error && !isOver(snapshot);
}

/** جولة أول حصة: حين يظهر الشريط بما فيه «اسأل» (بعد بدء التحية، وقبل خطأ أو نهاية) */
export function tourReady(snapshot: SessionSnapshot | null, askReady: boolean): boolean {
  return askReady && snapshot !== null && isNavigable(snapshot) && !snapshot.loading;
}

/** نقاش مفتوح يُستأنف منه الشرح بـ«كمّل» (ADR 0009): في الموضوع والمقدّمة وسؤال الفهم. */
export function offersContinue(snapshot: SessionSnapshot): boolean {
  const { phase } = snapshot;
  return snapshot.discussion !== null && (phase === "topic" || phase === "intro" || phase === "checkpoint");
}

/** أين بلغ المقطع الجاري، من 0 إلى 1؛ null بلا مقطع */
export function clipProgress(snapshot: SessionSnapshot): number | null {
  const p = snapshot.playback;
  return p?.clip && p.durationMs > 0 ? Math.min(1, Math.max(0, p.positionMs / p.durationMs)) : null;
}

/** أعمق ما تبنيه النواة من جديد مع كل لقطة: اللقطة ← `playback` ← `checkpoint` ← `choices` ← الاختيار ← حقوله. دون هذا العمق
    تُقارن اختيارات سؤال الفهم بالهوية فلا تتساوى لقطتان أبدًا، ويُعاد رسم الشاشة مع كل إطار ما دام السؤال معروضًا. */
const DEPTH = 5;

/**
 * هل اللقطتان سواء في كل ما يُرسم؟ الموضع وعدد العمليات المرسومة لا يُقارنان، وبلوغ آخر المقطع يُقارن مكانهما. النواة تبني بعض
 * الكائنات من جديد مع كل لقطة (الجملة، سؤال الفهم، النقاش، «ارجع لمكانك») فتُقارن بمحتواها إلى عمق محدود، وما ثبتت هويته
 * (ملف الدرس، المقطع) يُقارن بالهوية وحدها.
 */
export function sameScreen(a: SessionSnapshot, b: SessionSnapshot): boolean {
  return similar({ ...a, playback: visible(a.playback) }, { ...b, playback: visible(b.playback) }, DEPTH);
}

function visible(playback: SessionSnapshot["playback"]) {
  if (!playback) return null;
  const { positionMs, ...rest } = playback;
  return { ...rest, applied: 0, nearEnd: positionMs >= playback.durationMs - END_MS };
}

function similar(a: unknown, b: unknown, depth: number): boolean {
  if (Object.is(a, b)) return true;
  if (depth === 0 || typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => similar(x, b[i], depth - 1));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => similar(left[key], right[key], depth - 1));
}

/** موضع المقطع لخطّ التقدّم: يُكتب مع كل لقطة ويُقرأ في `ProgressLine` بلا حالة React. */
export type ProgressFeed = {
  get: () => number | null;
  subscribe: (listener: () => void) => () => void;
};

export function createProgressFeed(): ProgressFeed & { set: (value: number | null) => void } {
  let value: number | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (next === value) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
