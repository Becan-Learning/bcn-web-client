import { describe, expect, it } from "vitest";
import { planSchema, plansResponseSchema } from "./schema";
import { apiAll, apiFree, apiSingle, seedPlans } from "./plan-fixtures.test-helper";
import { breakdown, currentPaidPlan, formatPrice, isPaid, planById, toPlanView, VAT } from "./view";

describe("plans response schema", () => {
  it("parses the contract with the three Plans in display order", () => {
    const parsed = plansResponseSchema.parse({ plans: seedPlans });
    expect(parsed.plans.map((plan) => plan.id)).toEqual(["free", "single-course", "all-courses"]);
    expect(parsed.plans[0].liveAnswers).toEqual({ cap: 10 });
    expect(parsed.plans[1].liveAnswers).toBeNull();
    expect(parsed.plans[2]).toMatchObject({ comparePriceHalalas: 29900, scope: "all-courses", termEndsOn: "2027-01-31", featured: true });
    expect(parsed.plans[0]).toMatchObject({ comparePriceHalalas: null, scope: "free-chapter", termEndsOn: null, badge: null });
  });

  it("accepts an unlimited cap (null) and no published cap (null)", () => {
    expect(planSchema.parse({ ...apiAll, liveAnswers: { cap: null } }).liveAnswers).toEqual({ cap: null });
    expect(planSchema.parse({ ...apiAll, liveAnswers: null }).liveAnswers).toBeNull();
  });

  it("rejects the old time limits as the only limits", () => {
    const old = { ...apiSingle, liveAnswers: undefined, limits: { sessions: 25, seconds: 15000, enrollments: null, sessionSeconds: 1800, minStartSeconds: 180 } };
    expect(plansResponseSchema.safeParse({ plans: [old] }).success).toBe(false);
  });

  it.each([
    ["an empty list", { plans: [] }],
    ["no plans key", {}],
    ["a negative price", { plans: [{ ...apiSingle, priceHalalas: -1 }] }],
    ["a fractional price", { plans: [{ ...apiSingle, priceHalalas: 90.5 }] }],
    ["a string price", { plans: [{ ...apiSingle, priceHalalas: "9000" }] }],
    ["a missing struck-through price", { plans: [{ ...apiSingle, comparePriceHalalas: undefined }] }],
    ["a negative struck-through price", { plans: [{ ...apiSingle, comparePriceHalalas: -1 }] }],
    ["an unknown scope", { plans: [{ ...apiSingle, scope: "two-courses" }] }],
    ["a missing scope", { plans: [{ ...apiSingle, scope: undefined }] }],
    ["a malformed Term end", { plans: [{ ...apiSingle, termEndsOn: "31/01/2027" }] }],
    ["a missing Term end", { plans: [{ ...apiSingle, termEndsOn: undefined }] }],
    ["a missing name language", { plans: [{ ...apiSingle, name: { ar: "مادة واحدة" } }] }],
    ["an empty id", { plans: [{ ...apiSingle, id: "" }] }],
    ["a missing badge", { plans: [{ ...apiSingle, badge: undefined }] }],
    ["a negative cap", { plans: [{ ...apiSingle, liveAnswers: { cap: -1 } }] }],
    ["a missing cap", { plans: [{ ...apiSingle, liveAnswers: {} }] }],
    ["a missing liveAnswers key", { plans: [{ ...apiSingle, liveAnswers: undefined }] }],
    ["a non-boolean featured", { plans: [{ ...apiSingle, featured: "yes" }] }],
  ])("rejects %s", (_name, body) => {
    expect(plansResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe("plan view-model", () => {
  it("converts halalas to riyals and carries the struck-through price, scope, Term end and the Free cap", () => {
    expect(toPlanView(apiFree)).toEqual({
      id: "free", name: apiFree.name, price: 0, comparePrice: null, scope: "free-chapter", termEndsOn: null, liveAnswerCap: 10, badge: null, featured: false,
    });
    expect(toPlanView(apiSingle)).toMatchObject({ price: 79, comparePrice: 149, scope: "one-course", termEndsOn: "2027-01-31", liveAnswerCap: null, featured: false });
    expect(toPlanView(apiAll)).toMatchObject({ price: 99, comparePrice: 299, scope: "all-courses", featured: true });
  });

  it("changes with the backend's data: a new price and struck-through price need no web change", () => {
    const next = toPlanView({ ...apiSingle, priceHalalas: 14900, comparePriceHalalas: 29900 });
    expect(next).toMatchObject({ price: 149, comparePrice: 299 });
  });

  it("never carries a paid Plan's cap, even if the backend sent one", () => {
    expect(toPlanView(apiSingle).liveAnswerCap).toBeNull();
  });

  it("does not estimate chapters", () => {
    expect(Object.keys(toPlanView(apiSingle))).not.toContain("chapters");
  });

  it("calls a Plan paid when it opens more than the Free chapter", () => {
    expect(seedPlans.map((plan) => isPaid(toPlanView(plan)))).toEqual([false, true, true]);
  });

  it("formats prices with Latin digits and two decimals only when needed", () => {
    expect(formatPrice(toPlanView(apiAll).price)).toBe("99");
    expect(formatPrice(toPlanView({ ...apiAll, priceHalalas: 9990 }).price)).toBe("99.90");
    expect(formatPrice(0)).toBe("0");
  });

  it("derives net and VAT from the VAT-inclusive price", () => {
    expect(VAT).toBe(0.15);
    expect(breakdown(149)).toEqual({ net: 129.57, vat: 19.43, gross: 149 });
    expect(breakdown(79)).toEqual({ net: 68.7, vat: 10.3, gross: 79 });
    expect(breakdown(0)).toEqual({ net: 0, vat: 0, gross: 0 });
  });

  it("finds a Plan by id and reports the current Plan only when it has a price", () => {
    const plans = seedPlans.map(toPlanView);
    expect(planById(plans, "all-courses")?.price).toBe(99);
    expect(planById(plans, "gold")).toBeUndefined();
    expect(currentPaidPlan("single-course", plans)?.id).toBe("single-course");
    expect(currentPaidPlan("free", plans)).toBeNull();
    expect(currentPaidPlan("gold", plans)).toBeNull();
    expect(currentPaidPlan("single-course", null)).toBeNull();
    expect(currentPaidPlan(null, plans)).toBeNull();
  });
});
