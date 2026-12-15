import type { SessionSnapshot, Snapshot as PlaybackSnapshot } from "@becan/player";

/* Session snapshots for the screen tests: complete in fields with waiting values, and the test changes what it needs. For tests only. */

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

/** A lesson with two topics, for snapshots inside the lesson */
export const lessonOne = {
  format: 3, lesson: "l1", release: "20261201-1200", title: { ar: "الأول", en: "First" }, voice_key: "v", stage: "0.3.0", images: [],
  topics: [topic("a", "Alpha"), topic("b", "Beta")],
} as never;

/** A snapshot inside the topic `a` of the lesson `l1` */
export const inLesson = (over: Partial<SessionSnapshot> = {}): SessionSnapshot =>
  snapshot({ phase: "topic", lesson: "l1", manifest: lessonOne, topic: "a", ...over });

/** A comprehension question awaiting an answer */
export const checkpointView = (over: object = {}) =>
  ({
    type: "choice", attempt: 1, awaiting: true, disabled: [], field: null, typed: [],
    question: "متى تعترف إيرباص بالإيراد؟",
    choices: [{ key: "a", text: "عند توقيع العقد" }, { key: "b", text: "عند الدفع" }, { key: "c", text: "عند تسليم الطائرات" }],
    ...over,
  }) as PlaybackSnapshot["checkpoint"];
