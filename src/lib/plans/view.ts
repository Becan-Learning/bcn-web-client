import type { Localized } from "@/i18n/localized";
import type { ApiPlan } from "./schema";

/* Plans as the web shows them: derived from the server response, not written here.

   Prices **include 15% VAT**, so the net amount is derived from them, not the reverse:
   the student sees 149 and pays 149, and only the breakdown separates the parts. The visible phrases
   (hours, courses, sessions) are built from these numbers in `messages/`, not here. */

export const VAT = 0.15;

export type PlanView = {
  id: string;
  name: Localized;
  /** The price of one cycle in riyals including tax; free is 0 */
  price: number;
  /** Minutes in the cycle; null means no limit */
  minutes: number | null;
  /** The minutes translated to approximate hours; null if unknown or under half an hour */
  hours: number | null;
  /** The number of courses open at once; null means all your courses */
  courses: number | null;
  /** Sessions in the cycle; null means no limit */
  sessions: number | null;
  /** A justification, not decoration: it says when the plan helps, not that it is the best */
  badge: Localized | null;
  /** The plan highlighted visually */
  featured: boolean;
};

/* No Plan limits minutes, Sessions or Courses any more (ADR 0021), so the old fact rows have no source: they stay `null` ("no limit") until the plans page is rebuilt (web ticket 129)
   replaces its cards with what a Plan opens. */
export function toPlanView(plan: ApiPlan): PlanView {
  return {
    id: plan.id,
    name: plan.name,
    price: plan.priceHalalas / 100,
    minutes: null,
    hours: null,
    courses: null,
    sessions: null,
    badge: plan.badge,
    featured: plan.featured,
  };
}

export const planById = (plans: PlanView[], id: string) => plans.find((plan) => plan.id === id);

/** The price for display in Latin digits: 149 or 99.90 */
export const formatPrice = (price: number) => (Number.isInteger(price) ? String(price) : price.toFixed(2));

/** The net amount and tax are derived from a tax-inclusive price. */
export function breakdown(gross: number) {
  const net = gross / (1 + VAT);
  return {
    net: Math.round(net * 100) / 100,
    vat: Math.round((gross - net) * 100) / 100,
    gross,
  };
}

/* The current plan if it is paid (its price is above zero), otherwise null.
   The price is looked up in the plan list by its ID; if the list is unavailable (null) or the
   plan is missing from it, that means "not paid", so no payment UI appears without grounds. */
export function currentPaidPlan(planId: string | null | undefined, plans: PlanView[] | null): PlanView | null {
  if (!planId || !plans) return null;
  const plan = planById(plans, planId);
  return plan && plan.price > 0 ? plan : null;
}
