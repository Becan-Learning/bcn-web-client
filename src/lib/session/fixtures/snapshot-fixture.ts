import type { SessionSnapshot, Snapshot as PlaybackSnapshot } from "@becan/player";

/* لقطات الجلسة لاختبارات الشاشة: كاملة الحقول بقيم الانتظار، ويُغيَّر منها ما يحتاجه الاختبار. للاختبارات فقط. */

export const playback = (over: Partial<PlaybackSnapshot> = {}): PlaybackSnapshot => ({
  phase: "topic", topic: "t1", playing: false, loading: false,
  clip: { id: "track", ops: [], sentences: [], durationMs: 10_000 },
  positionMs: 10_000, durationMs: 10_000, sentence: null, applied: 0, checkpoint: null, greeting: null, generic: null, clipError: null, pace: "standard", error: null, slide: null,
  ...over,
} as PlaybackSnapshot);

export const snapshot = (over: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  phase: "greeting", lesson: "l1", manifest: null, topic: null, pace: "standard", paces: ["detailed", "standard", "revision"], topicPace: null, resume: null, next: null, back: null,
  loading: false, playback: playback(), error: null,
  discussion: null, chip: null, liveAnswersLeft: null, secondsLeft: null, ended: null, slide: null,
  ...over,
} as SessionSnapshot);

const topic = (slug: string, title: string) => ({ slug, title: { ar: title, en: title }, checkpoint: false, duration_ms: {}, slides: [] }) as never;

/** درس بموضوعين، للقطات داخل الدرس */
export const lessonOne = {
  format: 3, lesson: "l1", release: "R1", title: { ar: "الأول", en: "First" }, voice_key: "v", stage: "0.3.0", images: [],
  topics: [topic("a", "Alpha"), topic("b", "Beta")],
} as never;

/** لقطة داخل الموضوع `a` من الدرس `l1` */
export const inLesson = (over: Partial<SessionSnapshot> = {}): SessionSnapshot =>
  snapshot({ phase: "topic", lesson: "l1", manifest: lessonOne, topic: "a", ...over });

/** سؤال فهم ينتظر الإجابة */
export const checkpointView = (over: object = {}) =>
  ({
    type: "choice", attempt: 1, awaiting: true, disabled: [], field: null, typed: [],
    question: "متى تعترف إيرباص بالإيراد؟",
    choices: [{ key: "a", text: "عند توقيع العقد" }, { key: "b", text: "عند الدفع" }, { key: "c", text: "عند تسليم الطائرات" }],
    ...over,
  }) as PlaybackSnapshot["checkpoint"];
