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
  /* The Live answers of the current Plan assignment: the only limit a Plan sets. `cap` (the Extra Live answers in `granted` included) and `left` are null when unlimited; `resetsAt` is when a Free
     count starts again, null on a paid Plan. `countShown` and `warnAt` say whether the student sees the count and when the warning comes (the session screen and the Plan page read them). */
  liveAnswers: z.object({
    cap: z.number().int().nonnegative().nullable(),
    used: z.number().int().nonnegative(),
    /** The Extra Live answers staff gave this assignment, already part of `cap` */
    granted: z.number().int().nonnegative(),
    left: z.number().int().nonnegative().nullable(),
    countShown: z.boolean(),
    warnAt: z.number().int().nonnegative(),
    resetsAt: z.string().datetime({ offset: true }).nullable(),
  }),
});

export type Allowance = z.infer<typeof allowanceSchema>;
