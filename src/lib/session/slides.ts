import { titleIn, topicForSlide, type Lang, type LessonTopic, type SessionSnapshot, type SlidePage } from "@becan/player";
import { chapterBasePath } from "./content";

/* Pure slide logic: the source page from the session snapshot and its file's URL, the card ratio, the current slide, each card's mark, the thumbnail
   strip, the zoom keys, and the centering offset. The components (`slides-pdf.tsx` and its variants) only draw. */

/** The source page shown beside the stage: a PDF file published at `base/sources/{file}` next to `chapter.json`, with the page numbered from 1. */
export type { SlidePage };

/**
 * The page shown now from the session snapshot (`snapshot().slide`): for the current topic, else for its lesson; null with no source (and lessons published before
 * slides read as null). During a fetch (`loading`: the core has no player yet, or a jump is loading its lesson) it may read null for a moment, so the
 * previous page stays instead of a «لا سلايدات» (No slides) message flashing.
 */
export function shownSlide(previous: SlidePage | null, snapshot: SessionSnapshot | null): SlidePage | null {
  if (!snapshot || snapshot.loading) return snapshot?.slide ?? previous;
  return snapshot.slide;
}

/** The source file's URL: from the Chapter's base folder, with the same origin the JSON files are fetched from (`/cdn` on the same origin when the zone does not send CORS),
    because pdf.js reads the file with `fetch` the way the loader reads `chapter.json`. */
export function slideFileUrl(jsonOrigin: string, courseId: string, chapterNumber: number, file: string): string {
  const path = file.split("/").map(encodeURIComponent).join("/");
  return `${jsonOrigin}/${chapterBasePath(courseId, chapterNumber)}sources/${path}`;
}

/* Slides are usually 4:3; used until the real ratio of the file is read */
export const DEFAULT_SLIDE_RATIO = 4 / 3;

/* Width-to-height ratio from the file's page, or the default if the dimensions are not usable */
export function slideRatio(width: number, height: number): number {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
    ? width / height
    : DEFAULT_SLIDE_RATIO;
}

export type PickedSlide = { page: number; agentPage: number | null };

export type CurrentSlide = {
  /* The slide the column opens on now: the student's pick or the tutor's slide */
  page: number;
  /* The tutor's slide (from `scroll`), or null before it asks for a slide */
  tutorPage: number | null;
  /* The student picked a slide and the pick still stands */
  pickedActive: boolean;
};

/* The student's pick stands as long as the tutor has not asked for anything other than what it was asking for at that moment */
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

/* The card's mark:
   now    — the slide the tutor is explaining: a jade frame + the «الآن» (Now) tag
   picked — a slide the student picked that is not the tutor's slide: a neutral frame with no tag
   start  — the tutor has not asked for a slide yet and slide 1 is open: a jade frame with no tag
   other  — anything else: dimmed */
export type SlideMark = "now" | "picked" | "start" | "other";

export function slideMark(p: number, current: CurrentSlide): SlideMark {
  if (current.tutorPage !== null && p === current.tutorPage) return "now";
  if (current.pickedActive && p === current.page) return "picked";
  if (current.tutorPage === null && !current.pickedActive && p === current.page) return "start";
  return "other";
}

/* How many following pages are shown in the thumbnail strip when what the topic explains from the file is not known */
const NEXT_PAGES = 8;

/** The thumbnail strip under the shown slide (`panel` and `strip`): where it came from (`topic` or `next`), and the position of the shown one among the topic's slides. */
export type SlideStrip = {
  pages: number[];
  /** `topic` the current topic's pages, and `next` the pages following the shown one when nothing of the topic remains */
  from: "topic" | "next";
  /** «2 من 4 في هذا الموضوع» (2 of 4 in this topic); null if the shown one is not among them */
  inTopic: { number: number; total: number } | null;
};

/**
 * The current topic's pages (with the tutor's page if the student picked another) except the shown one; if none of them remain, the pages following the shown one.
 * Topic pages outside the file are ignored (`numPages` zero: its count is not known yet, so there is no upper bound).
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

/** Which page a key goes to in the zoomed slide, or null for a key that is not its concern. The arrows follow the interface language, not the language of the explanation inside the board: in
    Arabic the left arrow is next. It is not clamped here (the zoomed view limits the page to the file). */
export function zoomKeyTarget(key: string, locale: string, zoom: number, numPages: number): number | null {
  const [next, previous] = locale === "ar" ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
  if (key === next) return zoom + 1;
  if (key === previous) return zoom - 1;
  if (key === "Home") return 1;
  if (key === "End") return numPages;
  return null;
}

/* How far the scroll is offset so the item's middle lands in the container's middle on one axis */
export function centerDelta(
  containerStart: number,
  containerSize: number,
  itemStart: number,
  itemSize: number,
): number {
  return itemStart + itemSize / 2 - (containerStart + containerSize / 2);
}

/* Is the item wholly inside the container on the axis */
export function isWithin(
  containerStart: number,
  containerSize: number,
  itemStart: number,
  itemSize: number,
): boolean {
  return itemStart >= containerStart && itemStart + itemSize <= containerStart + containerSize;
}

/** Where «اشرح السلايد» (Explain the slide) jumps: the start of the topic that explains the slide, and its title in the explanation language for the name and the hint. */
export type ExplainTarget = { lesson: string; topic: string; title: string };

/** A lesson's topics as the session index fetches them (`useLessonTopics`): ready or failed to fetch; their absence is loading. */
export type LessonTopicsEntry = { status: "ready"; topics: readonly LessonTopic[] } | { status: "error" };

/**
 * The target of «اشرح السلايد» (Explain the slide) for a slide, or null so the button does not show: the first topic in teaching order in the Chapter that explains the slide (`topicForSlide`);
 * null when no topic explains it, or when it is the current topic itself (jumping to it repeats what is being heard now), or while the topics of a lesson
 * of the Chapter have not arrived yet (the first topic might be in a lesson not fetched, and a later topic would be jumped to by mistake).
 * `lessons` are the Chapter's lessons in order (`chapter.json`) and `topicsOf` is a lesson's topics (the current one from the snapshot and the rest from what was fetched).
 */
export function explainTarget({ lessons, topicsOf, slide, playing, lang }: {
  lessons: readonly { slug: string }[];
  topicsOf: (lesson: string) => LessonTopicsEntry | undefined;
  slide: SlidePage;
  /** The current position from the snapshot; with no topic (`null`) in the welcome or between lessons */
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
