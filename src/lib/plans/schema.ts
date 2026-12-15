import { z } from "zod";

/* The `GET /api/v1/plans` contract: docs/backend-courses-handoff.md.
   Every limit may be null, which means no limit. */

const limitSchema = z.number().int().nonnegative().nullable();
const localizedSchema = z.object({ ar: z.string().min(1), en: z.string().min(1) });

export const planSchema = z.object({
  id: z.string().min(1),
  name: localizedSchema,
  /** The price of one cycle including tax, in halalas */
  priceHalalas: z.number().int().nonnegative(),
  featured: z.boolean(),
  badge: localizedSchema.nullable(),
  limits: z.object({
    sessions: limitSchema,
    seconds: limitSchema,
    enrollments: limitSchema,
    sessionSeconds: limitSchema,
    minStartSeconds: limitSchema,
  }),
});

/* An empty list shows nothing, so it is treated as an invalid response. */
export const plansResponseSchema = z.object({ plans: z.array(planSchema).min(1) });

export type ApiPlan = z.infer<typeof planSchema>;
