import { createStage, type Stage } from "@becan/stage";
import { createSession, loadChapter, type Session, type SessionEvent } from "@becan/player";
import { createFakeClock, createMemoryLoader, type FakeClock } from "@becan/player/testing";

/* عدّة اختبارات الإجابة الحيّة (W5): فصل صغير بدرس واحد على النواة الحقيقية ومسرح حقيقي في jsdom
   (قياس النصوص والمعادلات يُستبدلان عند حدّهما). الموضوع `alpha` له سؤال فهم باختيار. للاختبارات فقط. */

const stubMeasure = (text: string, size: number) => text.length * size * 0.55;
const stubTypeset = (tex: string) => ({ w: tex.length * 600, h: 1000, paths: [], texts: [] });

const callout = (id: string, text: string, extra: Record<string, unknown> = {}) =>
  ({ op: "add", kind: "callout", id, meaning: `Callout ${id}`, props: { box: [40, 40, 400], role: "note", text, ...extra } });

const track = (lesson: string, lang: string, pace: string, topic: string, ms: number, ops: unknown[], sentences: unknown[]) => ({
  format: 3, lesson, topic, lang, pace, audio: `${lang}-${pace}.mp3`, duration_ms: ms, sentences, ops,
});

const piece = (name: string, ops: unknown[] = [], ms = 1000) =>
  [name, { audio: `ar-${name.replace("/", "-")}.mp3`, duration_ms: ms, sentences: [[0, ms - 100, name]], ops }] as const;

const choiceCheckpoint = {
  format: 3, topic: "alpha", lang: "ar", type: "choice", answer: "b", wrong: { a: "wrong/a", c: "wrong/c" },
  pieces: Object.fromEntries([
    piece("ask", [{ t: 0, op: "add", kind: "checkpoint", id: "cp", layer: "checkpoint", meaning: "Which one?", props: {
      question: "Which one?", choices: [{ key: "a", text: "Alpha" }, { key: "b", text: "Beta" }, { key: "c", text: "Gamma" }] } }], 3000),
    piece("confirm", [{ t: 0, ...callout("cp-ok", "Right", { layer: "explain", box: [704, 40, 256] }) }]),
    piece("wrong/a", [{ t: 0, ...callout("cp-wa", "Why", { box: [704, "cp/a@top", 256], gap: -6, role: "mistake" }) }], 1500),
    piece("wrong/c", [{ t: 0, ...callout("cp-wc", "Why", { box: [704, "cp/c@top", 256], gap: -6, role: "mistake" }) }], 1500),
    piece("right", [{ t: 0, ...callout("cp-right", "It is B", { layer: "explain", box: [704, 40, 256] }) }], 2000),
  ]),
};

/** درس `alpha` (سؤال فهم باختيار) ثم `beta`؛ ودروس أخرى بالمحتوى نفسه إن طُلبت (W7: نهاية درس غير نهاية الفصل) */
export function chapterFiles(lessons: string[] = ["lesson-one"]) {
  const chapter: Record<string, unknown> = {
    "chapter.json": {
      format: 3, course_id: "acc_101", chapter_id: "ch_3",
      lessons: lessons.map((slug) => ({ slug, title: { ar: `درس ${slug}`, en: `Lesson ${slug}` }, release: "R1" })),
    },
  };
  for (const slug of lessons) {
    const release: Record<string, unknown> = {
      "lesson.json": {
        format: 3, lesson: slug, release: "R1", title: { ar: `درس ${slug}`, en: `Lesson ${slug}` }, voice_key: "v", stage: "0.5.0", images: [],
        topics: [
          { slug: "alpha", title: { ar: "ألفا", en: "Alpha" }, checkpoint: true, duration_ms: {}, slides: [] },
          { slug: "beta", title: { ar: "بيتا", en: "Beta" }, checkpoint: false, duration_ms: {}, slides: [] },
        ],
      },
    };
    const alphaOps = [
      { t: 0, ...callout("co-q", "السؤال") },
      { t: 1000, ...callout("co-def", "التعريف", { box: [40, "co-q@bottom", 400], role: "definition" }) },
      { t: 2500, op: "add", kind: "list", id: "steps", meaning: "Steps", props: { box: [600, 300, 360], style: "number", items: [{ key: "a", text: "First" }] } },
    ];
    for (const lang of ["ar", "en"]) {
      for (const pace of ["detailed", "standard", "revision"]) {
        release[`alpha/${lang}-${pace}.json`] = track(slug, lang, pace, "alpha", 5000, alphaOps, [[0, 900, "One."], [1000, 2400, "Two."], [2500, 4500, "Three."]]);
        release[`beta/${lang}-${pace}.json`] = track(slug, lang, pace, "beta", 2000, [{ t: 0, ...callout("co-b", "Beta") }], [[0, 1800, "Only."]]);
      }
      release[`intro/${lang}.json`] = { format: 3, lesson: slug, lang, audio: `${lang}.mp3`, duration_ms: 3000, sentences: [[0, 1400, "Intro one."], [1500, 2900, "Intro two."]] };
    }
    release["alpha/checkpoint/ar.json"] = { ...choiceCheckpoint };
    for (const [path, file] of Object.entries(release)) chapter[`${slug}/R1/${path}`] = file;
  }
  return { chapter, storage: {} };
}

export const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export type LiveRig = {
  session: Session;
  clock: FakeClock;
  stage: Stage;
  svg: SVGSVGElement;
  events: SessionEvent[];
  /** كل عملية أُعطيها المسرح، نصًّا: عملية إجابة طُبّقت مرتين تظهر مرتين */
  applied: string[];
  /** يشغّل ما بقي من المقطع الجاري حتى نهايته */
  finish(): Promise<void>;
};

/** مسرح حقيقي على `svg` (jsdom: القياس والمعادلات مستبدلان عند حدّهما، والنقر بإحداثيات المسرح) */
export function createTestStage(svg: SVGSVGElement): { stage: Stage; real: Stage; applied: string[] } {
  const real = createStage(svg, { dir: "rtl", measure: stubMeasure, typeset: stubTypeset });
  const applied: string[] = [];
  const stage: Stage = {
    ...real,
    apply(op, opts) {
      for (const o of Array.isArray(op) ? op : [op]) applied.push(JSON.stringify(o));
      real.apply(op, opts);
    },
    tapAt: (x, y) => real.hitTest(x, y),
  };
  return { stage, real, applied };
}

export const liveClock = () => createFakeClock({ "alpha/ar-standard.mp3": 5000, "alpha/checkpoint/ar-ask.mp3": 3000, "intro/ar.mp3": 3000 }, 1000);

/** نواة حقيقية بمسرح حقيقي، بالعربية (اتجاه المسرح من لغة الشرح). */
export async function createLiveRig(liveAnswers?: { cap: number | null; used: number }, lessons?: string[]): Promise<LiveRig> {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  document.body.appendChild(svg);
  const { stage, real, applied } = createTestStage(svg);
  const loader = createMemoryLoader(chapterFiles(lessons));
  const clock = liveClock();
  const session = createSession({ stage, clock, loader, chapter: await loadChapter(loader), lang: "ar", pace: "standard", resume: null, liveAnswers });
  const events: SessionEvent[] = [];
  session.onEvent((event) => events.push(event));
  return {
    session, clock, stage: real, svg, events, applied,
    finish: async () => {
      clock.advance(clock.durationMs - clock.positionMs);
      await flush();
      await flush();
    },
  };
}
