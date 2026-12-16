import { titleIn, topicForSlide, type Lang, type LessonTopic, type SessionSnapshot, type SlidePage } from "@becan/player";
import { chapterBasePath } from "./content";

/* Pure slide logic: the source page from the session snapshot and its file's URL, the card ratio, the feed's pages and each one's mark, the keys of the large view, the centering offset and
   the target of «اشرح السلايد» (Explain the slide). The components (`slides-pdf.tsx` and what it draws) only draw. */

/** The source page shown beside or under the Stage: a PDF file published at `base/sources/{file}` next to `chapter.json`, with the page numbered from 1. */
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

/** A page number inside the file; `numPages` zero: its count is not known yet, so there is no upper bound */
export function clampPage(page: number, numPages: number): number {
  return Math.max(1, numPages > 0 ? Math.min(page, numPages) : page);
}

/** The feed: every page of the source file in file order, the untaught ones included */
export function feedPages(numPages: number): number[] {
  return Array.from({ length: numPages }, (_, i) => i + 1);
}

/** The slide's mark in the feed:
    `now`: the slide the explanation is on (`snapshot().slide`): a green frame and a label
    `topic`: another slide of the current topic: the same mark, quieter
    `other`: anything else */
export type SlideMark = "now" | "topic" | "other";

export function slideMark(page: number, { now, topicPages }: { now: number | null; topicPages: readonly number[] }): SlideMark {
  if (page === now) return "now";
  return topicPages.includes(page) ? "topic" : "other";
}

/** How many of the file's pages the current topic explains: each counted once, and one outside the file is not counted */
export function topicCount(topicPages: readonly number[], numPages: number): number {
  return new Set(topicPages.filter((page) => page >= 1 && page <= numPages)).size;
}

/** Which page a key goes to in the large view of a slide, or null for a key that is not its concern. The arrows follow the interface language, not the language of the explanation inside the board: in
    Arabic the left arrow is next. It is not clamped here (`clampPage` does). */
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
