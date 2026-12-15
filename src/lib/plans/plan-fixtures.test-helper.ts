import type { ApiPlan } from "./schema";
import { toPlanView, type PlanView } from "./view";

/* The three Plans the backend seeds (bcn-backend-main `seed-data/plans.ts`), as `GET /api/v1/plans` returns them, for the tests that need a Plan list. */
export const apiFree: ApiPlan = {
  id: "free",
  name: { ar: "مجاني", en: "Free" },
  priceHalalas: 0,
  comparePriceHalalas: null,
  scope: "free-chapter",
  termEndsOn: null,
  featured: false,
  badge: null,
  liveAnswers: { cap: 10 },
};

export const apiSingle: ApiPlan = {
  id: "single-course",
  name: { ar: "مادة واحدة", en: "Single course" },
  priceHalalas: 7900,
  comparePriceHalalas: 14900,
  scope: "one-course",
  termEndsOn: "2027-01-31",
  featured: false,
  badge: null,
  liveAnswers: null,
};

export const apiAll: ApiPlan = {
  id: "all-courses",
  name: { ar: "كل المواد", en: "All courses" },
  priceHalalas: 9900,
  comparePriceHalalas: 29900,
  scope: "all-courses",
  termEndsOn: "2027-01-31",
  featured: true,
  badge: null,
  liveAnswers: null,
};

export const seedPlans = [apiFree, apiSingle, apiAll];

export const viewFree = toPlanView(apiFree);
export const viewSingle = toPlanView(apiSingle);
export const viewAll = toPlanView(apiAll);

export const planView = (over: Partial<PlanView> = {}): PlanView => ({ ...viewSingle, ...over });
