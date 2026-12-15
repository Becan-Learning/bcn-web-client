import { z } from "zod";

/* The `GET /api/v1/plans` contract: docs/backend-courses-handoff.md, as changed by ADR 0021 in the workspace repo (backend PRs 101 and 102): a Plan carries its price, an optional struck-through price,
   what it opens (`scope`) and its Term end, and a Live answer cap only when the count is shown to the student (Free). A paid Plan past its Term end is not in the list. */

const localizedSchema = z.object({ ar: z.string().min(1), en: z.string().min(1) });

export const PLAN_SCOPES = ["free-chapter", "one-course", "all-courses"] as const;
export type PlanScope = (typeof PLAN_SCOPES)[number];

export const planSchema = z.object({
  id: z.string().min(1),
  name: localizedSchema,
  /** The price of one cycle including tax, in halalas */
  priceHalalas: z.number().int().nonnegative(),
  /** The struck-through price in halalas, shown beside the price; null when there is none */
  comparePriceHalalas: z.number().int().nonnegative().nullable(),
  /** What the Plan opens: the Free chapter of every Course, one whole Course, or every Course */
  scope: z.enum(PLAN_SCOPES),
  /** The last day of a paid Plan (`YYYY-MM-DD`, the end of that day in Riyadh); null for Free */
  termEndsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  featured: z.boolean(),
  badge: localizedSchema.nullable(),
  /** The cap per assignment, null for a Plan whose count is not published or whose cap is unlimited (`cap: null`) */
  liveAnswers: z.object({ cap: z.number().int().nonnegative().nullable() }).nullable(),
});

/* An empty list shows nothing, so it is treated as an invalid response. */
export const plansResponseSchema = z.object({ plans: z.array(planSchema).min(1) });

export type ApiPlan = z.infer<typeof planSchema>;
