import type { Chapter } from "@/lib/courses/schema";
import type { Allowance } from "./schema";

/** `open`: the student may start it. `locked`: the Plan does not open it. `unpublished`: not a Chapter anyone can start yet. */
export type ChapterAccess = "open" | "locked" | "unpublished";

/* Does the student's Plan open this Chapter? The single decision for the course page and the session page (ADR 0021): a Chapter is open when it is the Course's Free chapter,
   or the Plan covers the Course (every Course, or the one it names). The backend decides again when the Session opens (403 `CHAPTER_LOCKED`).
   An unlimited account (an admin with two-step verification, `tutor:unlimited` on the server) opens any Chapter, published or not: this is how a Chapter is tested before it is published.
   When the Allowance could not be read (`null`) a published Chapter counts as open: the server is the one that refuses, and the session screen then returns the student to the course page. */
export function chapterAccess({ allowance, courseId, chapter }: {
  allowance: Allowance | null;
  courseId: string;
  chapter: Pick<Chapter, "published" | "free">;
}): ChapterAccess {
  if (allowance?.unlimited) return "open";
  if (!chapter.published) return "unpublished";
  if (!allowance || chapter.free) return "open";
  const { scope, courseId: planCourseId } = allowance.plan;
  if (scope === "all-courses" || (scope === "one-course" && planCourseId === courseId)) return "open";
  return "locked";
}
