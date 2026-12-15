import { z } from "zod";

/* `GET /api/v1/me/allowance` (hand-off §10, ADR 0021): what the student's Plan opens. No Plan limits Session time, Sessions or Enrollments,
   so there is no usage and no minutes here; the Live answer count is the only limit and belongs to the session screen. */
export const allowanceSchema = z.object({
  /* True only for an admin with two-step verification enabled */
  unlimited: z.boolean(),
  plan: z.object({
    id: z.string().min(1),
    name: z.object({ ar: z.string().min(1), en: z.string().min(1) }),
    /** What the Plan opens: the Free chapter of every Course, every Chapter of one Course, or every Chapter of every Course */
    scope: z.enum(["free-chapter", "one-course", "all-courses"]),
    /** The Course a `one-course` Plan opens; null for the other scopes */
    courseId: z.string().min(1).nullable(),
    /** The last day (`YYYY-MM-DD`, Riyadh) the Plan holds; null when it does not end */
    termEndsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  }),
  period: z.object({
    start: z.string().datetime({ offset: true }),
    end: z.string().datetime({ offset: true }),
  }),
  limits: z.object({
    liveAnswersPerSession: z.number().int().nonnegative().nullable(),
  }),
});

export type Allowance = z.infer<typeof allowanceSchema>;
