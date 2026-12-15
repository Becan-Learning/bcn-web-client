import { z } from "zod";

/* The `GET /api/v1/plans` contract: docs/backend-courses-handoff.md, as changed by ADR 0021 in the workspace repo: a Plan carries only its Live answer cap, and only when the count is shown to the student (Free). */

const localizedSchema = z.object({ ar: z.string().min(1), en: z.string().min(1) });

export const planSchema = z.object({
  id: z.string().min(1),
  name: localizedSchema,
  /** The price of one cycle including tax, in halalas */
  priceHalalas: z.number().int().nonnegative(),
  featured: z.boolean(),
  badge: localizedSchema.nullable(),
  /** The cap per assignment, null for a Plan whose count is not published or whose cap is unlimited (`cap: null`) */
  liveAnswers: z.object({ cap: z.number().int().nonnegative().nullable() }).nullable(),
});

/* An empty list shows nothing, so it is treated as an invalid response. */
export const plansResponseSchema = z.object({ plans: z.array(planSchema).min(1) });

export type ApiPlan = z.infer<typeof planSchema>;
