import type { Localized } from "@/i18n/localized";
import type { ApiPlan, PlanScope } from "./schema";

/* Plans as the web shows them: derived from the server response, not written here, so a price or a
   struck-through price changed in the backend's Plan data changes the cards with no web change.
   Prices **include 15% VAT**, so the net amount is derived from them, not the reverse:
   the student sees 99 and pays 99, and only the breakdown separates the parts. The visible phrases
   are in `messages/` and chosen by `scope`, not here. */

export const VAT = 0.15;

export type PlanView = {
  id: string;
  name: Localized;
  /** The price in riyals including tax; free is 0 */
  price: number;
  /** The struck-through price in riyals, or null when the Plan has none */
  comparePrice: number | null;
  /** What the Plan opens */
  scope: PlanScope;
  /** The last day of a paid Plan, `YYYY-MM-DD`; null for Free */
  termEndsOn: string | null;
  /** The Live answer cap, only when the backend publishes it (Free); null for a paid Plan, whose cap is never shown */
  liveAnswerCap: number | null;
  /** A justification, not decoration: it says when the plan helps, not that it is the best */
  badge: Localized | null;
  /** The plan highlighted visually */
  featured: boolean;
};

export function toPlanView(plan: ApiPlan): PlanView {
  return {
    id: plan.id,
    name: plan.name,
    price: plan.priceHalalas / 100,
    comparePrice: plan.comparePriceHalalas === null ? null : plan.comparePriceHalalas / 100,
    scope: plan.scope,
    termEndsOn: plan.termEndsOn,
    liveAnswerCap: plan.liveAnswers?.cap ?? null,
    badge: plan.badge,
    featured: plan.featured,
  };
}

/** A paid Plan is one that opens more than the Free chapter. */
export const isPaid = (plan: PlanView) => plan.scope !== "free-chapter";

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
