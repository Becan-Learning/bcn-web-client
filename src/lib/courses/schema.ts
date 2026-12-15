import { z } from "zod";
import { safeIcon, safeTone } from "./presentation";

const localizedSchema = z.object({ ar: z.string().min(1), en: z.string().min(1) });
const idSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/);
const countSchema = z.number().int().nonnegative();

export const courseSummarySchema = z.object({
  id: idSchema,
  code: z.string().min(1),
  name: localizedSchema,
  institution: z.object({ id: idSchema, name: localizedSchema }),
  icon: z.string().transform(safeIcon),
  tone: z.string().transform(safeTone),
  chapterCount: countSchema,
  publishedChapterCount: countSchema,
});
export const paceSchema = z.enum(["detailed", "standard", "revision"]);
/** Chapter availability (ADR 0019): for each available explanation language, its Paces in the server's order. An unavailable language has no key, and nothing available is `{}`.
    An unknown key is dropped by parsing, and an empty array reads as "unavailable" (`availableLanguages`) so it does not drop the whole course page. */
export const availabilitySchema = z.object({
  Arabic: z.array(paceSchema).optional(),
  English: z.array(paceSchema).optional(),
});
export const chapterSchema = z.object({
  number: z.number().int().positive(),
  title: localizedSchema,
  minutes: z.number().int().positive(),
  lessonCount: countSchema,
  published: z.boolean(),
  /** The Course's Free chapter (its lowest-numbered published Chapter): every Plan opens it, and exactly one Chapter of a Course with a published Chapter has it (ADR 0021) */
  free: z.boolean(),
  availability: availabilitySchema,
});
export const courseSchema = courseSummarySchema.extend({ chapters: z.array(chapterSchema) });
export const coursesSchema = z.array(courseSummarySchema);
export const enrollmentSchema = z.object({
  enrolledAt: z.string().datetime({ offset: true }),
  course: courseSummarySchema,
});
export const enrollmentsSchema = z.array(enrollmentSchema);
export const backendErrorSchema = z.object({
  error: z.object({ message: z.string(), code: z.string().optional() }),
});

export type CourseSummary = z.infer<typeof courseSummarySchema>;
export type Course = z.infer<typeof courseSchema>;
export type Chapter = z.infer<typeof chapterSchema>;
export type Availability = z.infer<typeof availabilitySchema>;
export type Enrollment = z.infer<typeof enrollmentSchema>;
