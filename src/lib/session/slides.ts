import { titleIn, topicForSlide, type Lang, type LessonTopic, type SessionSnapshot, type SlidePage } from "@becan/player";
import { chapterBasePath } from "./content";

/* منطق السلايدات النقيّ: صفحة المصدر من لقطة الجلسة ورابط ملفها، ونسبة البطاقة، والسلايد الحالي، وعلامة كل بطاقة، وشريط
   المصغّرات، ومفاتيح التكبير، وإزاحة التوسيط. المكوّنات (`slides-pdf.tsx` وأشكاله) ترسم فقط. */

/** صفحة المصدر التي تُعرض بجانب المسرح: ملف PDF منشور في `base/sources/{file}` بجانب `chapter.json`، والصفحة من 1. */
export type { SlidePage };

/**
 * الصفحة المعروضة الآن من لقطة الجلسة (`snapshot().slide`): للموضوع الجاري وإلا لدرسه؛ null بلا مصدر (ودروس نُشرت قبل
 * السلايدات تُقرأ null). أثناء جلبٍ (`loading`: النواة بلا مشغّل بعد، أو قفزة تحمّل درسها) قد تُقرأ null لحظة، فتبقى
 * الصفحة السابقة بدل أن تومض رسالة «لا سلايدات».
 */
export function shownSlide(previous: SlidePage | null, snapshot: SessionSnapshot | null): SlidePage | null {
  if (!snapshot || snapshot.loading) return snapshot?.slide ?? previous;
  return snapshot.slide;
}

/** رابط ملف المصدر: من مجلد قاعدة الفصل، بالأصل نفسه الذي تُجلب منه ملفات JSON (`/cdn` بنفس الأصل حين لا ترسل المنطقة CORS)
    لأن pdf.js يقرأ الملف بـ`fetch` كما يقرأ المحمِّل `chapter.json`. */
export function slideFileUrl(jsonOrigin: string, courseId: string, chapterNumber: number, file: string): string {
  const path = file.split("/").map(encodeURIComponent).join("/");
  return `${jsonOrigin}/${chapterBasePath(courseId, chapterNumber)}sources/${path}`;
}

/* السلايدات المعتادة 4:3؛ تُستعمل إلى أن تُقرأ نسبة الملف الحقيقية */
export const DEFAULT_SLIDE_RATIO = 4 / 3;

/* نسبة العرض إلى الارتفاع من صفحة الملف، أو الافتراضية إن لم تصلح الأبعاد */
export function slideRatio(width: number, height: number): number {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
    ? width / height
    : DEFAULT_SLIDE_RATIO;
}

export type PickedSlide = { page: number; agentPage: number | null };

export type CurrentSlide = {
  /* السلايد الذي يُفتح عليه العمود الآن: اختيار الطالب أو سلايد المعلّم */
  page: number;
  /* سلايد المعلّم (من `scroll`)، أو null قبل أن يطلب سلايد */
  tutorPage: number | null;
  /* الطالب اختار سلايد وما زال اختياره قائمًا */
  pickedActive: boolean;
};

/* اختيار الطالب قائم ما دام المعلّم لم يطلب غير ما كان يطلبه لحظته */
export function currentSlide({
  picked,
  agentPage,
  numPages,
}: {
  picked: PickedSlide | null;
  agentPage: number | null;
  numPages: number;
}): CurrentSlide {
  const clamp = (p: number) => (numPages > 0 ? Math.min(Math.max(p, 1), numPages) : p);
  const pickedActive = picked !== null && picked.agentPage === agentPage;
  const tutorPage = agentPage === null ? null : clamp(agentPage);
  return {
    page: pickedActive ? clamp(picked.page) : (tutorPage ?? 1),
    tutorPage,
    pickedActive,
  };
}

/* علامة البطاقة:
   now    — السلايد الذي يشرحه المعلّم: إطار جوزي + وسم «الآن»
   picked — سلايد اختاره الطالب وليس سلايد المعلّم: إطار محايد بلا وسم
   start  — لم يطلب المعلّم سلايد بعد وسلايد 1 مفتوح: إطار جوزي بلا وسم
   other  — غيرها: خافتة */
export type SlideMark = "now" | "picked" | "start" | "other";

export function slideMark(p: number, current: CurrentSlide): SlideMark {
  if (current.tutorPage !== null && p === current.tutorPage) return "now";
  if (current.pickedActive && p === current.page) return "picked";
  if (current.tutorPage === null && !current.pickedActive && p === current.page) return "start";
  return "other";
}

/* كم صفحة تالية تُعرض في شريط المصغّرات حين لا يُعرف ما يشرحه الموضوع من الملف */
const NEXT_PAGES = 8;

/** شريط المصغّرات تحت السلايد المعروض (`panel` و`strip`): من أين جاء (`topic` أو `next`)، وموضع المعروض بين سلايدات الموضوع. */
export type SlideStrip = {
  pages: number[];
  /** `topic` صفحات الموضوع الجاري، و`next` الصفحات التالية للمعروض حين لا يبقى من الموضوع شيء */
  from: "topic" | "next";
  /** «2 من 4 في هذا الموضوع»؛ null إن لم يكن المعروض منها */
  inTopic: { number: number; total: number } | null;
};

/**
 * صفحات الموضوع الجاري (ومعها صفحة المعلّم إن اختار الطالب غيرها) عدا المعروضة؛ وإن لم يبقَ منها شيء فالصفحات التالية للمعروضة.
 * صفحات الموضوع خارج الملف تُهمل (`numPages` صفر: لم يُعرف عددها بعد، فلا حدّ أعلى).
 */
export function slideStrip({
  current,
  topicPages,
  numPages,
}: {
  current: CurrentSlide;
  topicPages: readonly number[];
  numPages: number;
}): SlideStrip {
  const { page } = current;
  const inRange = (p: number) => p >= 1 && (numPages === 0 || p <= numPages);
  const ofTopic = topicPages.filter(inRange);
  const withTutor = ofTopic.length > 0 && current.tutorPage !== null ? [...ofTopic, current.tutorPage] : ofTopic;
  const fromTopic = [...new Set(withTutor)].filter((p) => p !== page);
  const topicIndex = ofTopic.indexOf(page);
  return {
    pages:
      fromTopic.length > 0
        ? fromTopic
        : Array.from({ length: NEXT_PAGES }, (_, i) => page + 1 + i).filter((p) => numPages > 0 && p <= numPages),
    from: fromTopic.length > 0 ? "topic" : "next",
    inTopic: topicIndex >= 0 ? { number: topicIndex + 1, total: ofTopic.length } : null,
  };
}

/** إلى أي صفحة يذهب مفتاح في السلايد المكبَّر، أو null لمفتاح لا يخصّه. الأسهم تتبع لغة الواجهة لا لغة الشرح داخل السبورة: في
    العربية السهم الأيسر هو التالي. لا يُقصّ هنا (المكبَّر يحصر الصفحة في الملف). */
export function zoomKeyTarget(key: string, locale: string, zoom: number, numPages: number): number | null {
  const [next, previous] = locale === "ar" ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
  if (key === next) return zoom + 1;
  if (key === previous) return zoom - 1;
  if (key === "Home") return 1;
  if (key === "End") return numPages;
  return null;
}

/* كم يُزاح التمرير ليقع منتصف العنصر في منتصف الحاوية على محورٍ واحد */
export function centerDelta(
  containerStart: number,
  containerSize: number,
  itemStart: number,
  itemSize: number,
): number {
  return itemStart + itemSize / 2 - (containerStart + containerSize / 2);
}

/* العنصر داخل الحاوية كاملًا على المحور */
export function isWithin(
  containerStart: number,
  containerSize: number,
  itemStart: number,
  itemSize: number,
): boolean {
  return itemStart >= containerStart && itemStart + itemSize <= containerStart + containerSize;
}

/** إلى أين يقفز «اشرح السلايد»: بداية الموضوع الذي يشرح السلايد، وعنوانه بلغة الشرح للاسم والتلميح. */
export type ExplainTarget = { lesson: string; topic: string; title: string };

/** مواضيع درس كما يجلبها فهرس الحصة (`useLessonTopics`): جاهزة أو فشل جلبها؛ غيابها تحميل. */
export type LessonTopicsEntry = { status: "ready"; topics: readonly LessonTopic[] } | { status: "error" };

/**
 * هدف «اشرح السلايد» لسلايد، أو null فلا يظهر الزرّ: أول موضوع بترتيب التدريس في الفصل يشرح السلايد (`topicForSlide`)؛
 * null حين لا موضوع يشرحه، أو حين هو الموضوع الجاري نفسه (القفز إليه إعادةٌ لما يُسمع الآن)، أو ما دامت مواضيع درسٍ
 * من الفصل لم تصل بعد (قد يكون الموضوع الأول في درس لم يُجلب فيُقفز إلى موضوع لاحق خطأً).
 * `lessons` دروس الفصل بترتيبها (`chapter.json`) و`topicsOf` مواضيع الدرس (الجاري من اللقطة والبقية مما جُلب).
 */
export function explainTarget({ lessons, topicsOf, slide, playing, lang }: {
  lessons: readonly { slug: string }[];
  topicsOf: (lesson: string) => LessonTopicsEntry | undefined;
  slide: SlidePage;
  /** الموضع الجاري من اللقطة؛ بلا موضوع (`null`) في الترحيب أو بين الدروس */
  playing: { lesson: string | null; topic: string | null } | null;
  lang: Lang;
}): ExplainTarget | null {
  const taught: { lesson: string; topics: readonly LessonTopic[] }[] = [];
  for (const { slug } of lessons) {
    const entry = topicsOf(slug);
    if (entry?.status !== "ready") return null;
    taught.push({ lesson: slug, topics: entry.topics });
  }
  const hit = topicForSlide(taught, slide);
  if (!hit) return null;
  if (playing && playing.lesson === hit.lesson && playing.topic === hit.topic) return null;
  const topic = taught.find((l) => l.lesson === hit.lesson)?.topics.find((t) => t.slug === hit.topic);
  return topic ? { ...hit, title: titleIn(topic.title, lang, topic.slug) } : null;
}
