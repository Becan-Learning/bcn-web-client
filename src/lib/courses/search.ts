import type { Localized } from "@/i18n/localized";

/* The one way a student's typing is matched against Courses: the catalog finder (`/courses`) and the payment page's Course picker use it, so the two never disagree.

   A Course matches when the query is part of its name in **either** language, or part of its code with or without the space (`CS 101`, `cs101`, `cs 101` all find `CS 101`). Arabic is folded so the common spellings meet
   (hamza forms of alef, the dotless and dotted ya, the ta marbuta and the vowel marks do not decide a match). */

export type SearchableCourse = { code: string; name: Localized };

const MARKS = /[ً-ٰٟـ]/g;

/** Lowercase, Arabic folded: what both sides of a comparison are reduced to. */
export function fold(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(MARKS, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}

const squash = (text: string) => text.replace(/\s+/g, "");

/** Whether `course` answers `query`. An empty query matches everything. */
export function matchesCourse(course: SearchableCourse, query: string): boolean {
  const q = fold(query).trim();
  if (!q) return true;
  const compact = squash(q);
  const code = fold(course.code);
  return fold(course.name.ar).includes(q) || fold(course.name.en).includes(q) || code.includes(q) || squash(code).includes(compact);
}

export type ArrangeableCourse = SearchableCourse & { id: string; institution: { id: string } };

/** The Courses that answer the filters, the student's own first. `institutionId` of `null` means every university. The order inside each group is the order given. */
export function arrangeCourses<T extends ArrangeableCourse>(
  courses: readonly T[],
  { query, institutionId, ownIds }: { query: string; institutionId: string | null; ownIds: ReadonlySet<string> },
): { own: T[]; rest: T[] } {
  const matching = courses.filter((course) => (institutionId === null || course.institution.id === institutionId) && matchesCourse(course, query));
  return { own: matching.filter((course) => ownIds.has(course.id)), rest: matching.filter((course) => !ownIds.has(course.id)) };
}
