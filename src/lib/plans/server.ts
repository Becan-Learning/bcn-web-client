import "server-only";

import { readBackend } from "@/lib/backend/read-backend";
import { getAllowance } from "@/lib/allowance/server";
import { requestHasSessionCookie } from "@/lib/auth/session";
import { plansResponseSchema } from "./schema";
import type { PlanScope } from "./schema";
import { toPlanView, type PlanView } from "./view";

export type PlansResult = { ok: true; plans: PlanView[] } | { ok: false };

/* The plans shown, in display order: public and cached for five minutes like the catalog.
   A failure does not throw: the page decides what to show (hide the section or an error state). */
export async function getPlans(): Promise<PlansResult> {
  const result = await readBackend("/plans", plansResponseSchema, { next: { revalidate: 300 } });
  return result.ok ? { ok: true, plans: result.data.plans.map(toPlanView) } : { ok: false };
}

/** `scope` is what the student's Plan opens, read from their allowance (not from the plan list, which leaves out a Plan taken off sale that they still hold). The plans page tells a Single course student (an Upgrade is theirs) from an All courses one (nothing to buy). */
export type Viewer = { signedIn: boolean; planId: string | null; scope: PlanScope | null };

/* Who is viewing the page: a visitor with no cookie does not call the server at all. A failure to read the
   limits does not bring the page down; their current plan just is not marked. */
export async function getViewer(): Promise<Viewer> {
  if (!(await requestHasSessionCookie())) return { signedIn: false, planId: null, scope: null };
  const allowance = await getAllowance();
  return { signedIn: true, planId: allowance.ok ? allowance.data.plan.id : null, scope: allowance.ok ? allowance.data.plan.scope : null };
}
