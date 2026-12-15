import "server-only";

import { backendUrl } from "@/lib/auth/backend";
import { getAllowance } from "@/lib/allowance/server";
import { requestHasSessionCookie } from "@/lib/auth/session";
import { plansResponseSchema } from "./schema";
import { toPlanView, type PlanView } from "./view";

export type PlansResult = { ok: true; plans: PlanView[] } | { ok: false };

/* The plans shown, in display order: public and cached for five minutes like the catalog.
   A failure does not throw: the page decides what to show (hide the section or an error state). */
export async function getPlans(): Promise<PlansResult> {
  try {
    const response = await fetch(`${backendUrl()}/api/v1/plans`, { next: { revalidate: 300 } });
    if (!response.ok) {
      console.error("Plans request failed", { status: response.status });
      return { ok: false };
    }
    const parsed = plansResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error("Invalid plans response");
      return { ok: false };
    }
    return { ok: true, plans: parsed.data.plans.map(toPlanView) };
  } catch {
    console.error("Plans request failed");
    return { ok: false };
  }
}

export type Viewer = { signedIn: boolean; planId: string | null };

/* Who is viewing the page: a visitor with no cookie does not call the server at all. A failure to read the
   limits does not bring the page down; their current plan just is not marked. */
export async function getViewer(): Promise<Viewer> {
  if (!(await requestHasSessionCookie())) return { signedIn: false, planId: null };
  const allowance = await getAllowance();
  return { signedIn: true, planId: allowance.ok ? allowance.data.plan.id : null };
}
