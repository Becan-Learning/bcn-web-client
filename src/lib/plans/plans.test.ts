import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { coursesLabel, hoursLabel, minutesLabel, sessionsLabel, type FactsTranslator } from "./labels";
import { planSchema, plansResponseSchema, type ApiPlan } from "./schema";
import { breakdown, currentPaidPlan, formatPrice, planById, toPlanView, VAT } from "./view";

const free: ApiPlan = {
  id: "free",
  name: { ar: "باقة مجانية", en: "Free plan" },
  priceHalalas: 0,
  featured: false,
  badge: null,
  liveAnswers: { cap: 10 },
};
const lite: ApiPlan = {
  id: "lite",
  name: { ar: "باقة لايت", en: "Lite plan" },
  priceHalalas: 9000,
  featured: true,
  badge: { ar: "الأنسب للبداية", en: "Best for getting started" },
  liveAnswers: null,
};
const pro: ApiPlan = {
  id: "pro",
  name: { ar: "باقة برو", en: "Pro plan" },
  priceHalalas: 14900,
  featured: false,
  badge: { ar: "الأنسب قبل الاختبارات", en: "Best before exams" },
  liveAnswers: null,
};

describe("plans response schema", () => {
  it("parses the contract with the seed Plans in display order", () => {
    const parsed = plansResponseSchema.parse({ plans: [free, lite, pro] });
    expect(parsed.plans.map((plan) => plan.id)).toEqual(["free", "lite", "pro"]);
    expect(parsed.plans[0].liveAnswers).toEqual({ cap: 10 });
    expect(parsed.plans[1].liveAnswers).toBeNull();
    expect(parsed.plans[0].badge).toBeNull();
  });
  it("accepts an unlimited cap (null) and no published cap (null)", () => {
    expect(planSchema.parse({ ...pro, liveAnswers: { cap: null } }).liveAnswers).toEqual({ cap: null });
    expect(planSchema.parse({ ...pro, liveAnswers: null }).liveAnswers).toBeNull();
  });
  it("rejects the old time limits as the only limits", () => {
    const old = { ...lite, liveAnswers: undefined, limits: { sessions: 25, seconds: 15000, enrollments: null, sessionSeconds: 1800, minStartSeconds: 180 } };
    expect(plansResponseSchema.safeParse({ plans: [old] }).success).toBe(false);
  });
  it.each([
    ["an empty list", { plans: [] }],
    ["no plans key", {}],
    ["a negative price", { plans: [{ ...lite, priceHalalas: -1 }] }],
    ["a fractional price", { plans: [{ ...lite, priceHalalas: 90.5 }] }],
    ["a string price", { plans: [{ ...lite, priceHalalas: "9000" }] }],
    ["a missing name language", { plans: [{ ...lite, name: { ar: "باقة لايت" } }] }],
    ["an empty id", { plans: [{ ...lite, id: "" }] }],
    ["a missing badge", { plans: [{ ...lite, badge: undefined }] }],
    ["a negative cap", { plans: [{ ...lite, liveAnswers: { cap: -1 } }] }],
    ["a missing cap", { plans: [{ ...lite, liveAnswers: {} }] }],
    ["a missing liveAnswers key", { plans: [{ ...lite, liveAnswers: undefined }] }],
    ["a non-boolean featured", { plans: [{ ...lite, featured: "yes" }] }],
  ])("rejects %s", (_name, body) => {
    expect(plansResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe("plan view-model", () => {
  it("converts halalas to riyals and leaves the old time facts empty: no Plan limits minutes, Sessions or Courses", () => {
    expect(toPlanView(free)).toEqual({
      id: "free", name: free.name, price: 0, minutes: null, hours: null, courses: null, sessions: null, badge: null, featured: false,
    });
    expect(toPlanView(lite)).toMatchObject({ price: 90, featured: true, badge: lite.badge });
    expect(toPlanView(pro)).toMatchObject({ price: 149 });
  });
  it("does not estimate chapters", () => {
    expect(Object.keys(toPlanView(lite))).not.toContain("chapters");
  });
  it("formats prices with Latin digits and two decimals only when needed", () => {
    expect(formatPrice(toPlanView(pro).price)).toBe("149");
    expect(formatPrice(toPlanView({ ...pro, priceHalalas: 9990 }).price)).toBe("99.90");
    expect(formatPrice(0)).toBe("0");
  });
  it("derives net and VAT from the VAT-inclusive price", () => {
    expect(VAT).toBe(0.15);
    expect(breakdown(149)).toEqual({ net: 129.57, vat: 19.43, gross: 149 });
    expect(breakdown(90)).toEqual({ net: 78.26, vat: 11.74, gross: 90 });
    expect(breakdown(0)).toEqual({ net: 0, vat: 0, gross: 0 });
  });
  it("finds a Plan by id and reports the current Plan only when it has a price", () => {
    const plans = [free, lite, pro].map(toPlanView);
    expect(planById(plans, "pro")?.price).toBe(149);
    expect(planById(plans, "gold")).toBeUndefined();
    expect(currentPaidPlan("lite", plans)?.id).toBe("lite");
    expect(currentPaidPlan("free", plans)).toBeNull();
    expect(currentPaidPlan("gold", plans)).toBeNull();
    expect(currentPaidPlan("lite", null)).toBeNull();
    expect(currentPaidPlan(null, plans)).toBeNull();
  });
});

describe("plan labels", () => {
  const facts = (locale: "ar" | "en") =>
    createTranslator({ locale, messages: locale === "ar" ? ar : en, namespace: "PlanFacts" }) as unknown as FactsTranslator;
  const views = [free, lite, pro].map(toPlanView);

  it.each(["ar", "en"] as const)("handles courses, sessions and minutes counts and null limits in %s", (locale) => {
    const t = facts(locale);
    const plan = { ...views[1], courses: 3, sessions: 12, minutes: null, hours: null };
    expect(coursesLabel(t, plan)).toContain("3");
    expect(sessionsLabel(t, plan)).toContain("12");
    expect(hoursLabel(t, plan)).toBeNull();
    const none = { ...plan, sessions: null };
    expect(sessionsLabel(t, none)).toBe(locale === "ar" ? "حصص بلا حد" : "Unlimited sessions");
    expect(minutesLabel(t, plan)).toBe(locale === "ar" ? "دقائق بلا حد" : "Unlimited minutes");
    for (const text of [coursesLabel(t, plan), sessionsLabel(t, plan), minutesLabel(t, plan)]) expect(text).not.toMatch(/[٠-٩]|null/);
  });
});
