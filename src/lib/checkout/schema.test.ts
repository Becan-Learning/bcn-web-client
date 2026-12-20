import { describe, expect, it } from "vitest";
import { paymentSchema, quoteSchema } from "./schema";

const plan = (id: string, scope: string) => ({ id, name: { ar: "أ", en: "A" }, scope });
const course = { id: "cs101", code: "CS101", name: { ar: "م", en: "C" } };
const base = { priceHalalas: 7900, comparePriceHalalas: null, discountHalalas: 0, coupon: null, totalHalalas: 7900, currency: "SAR", publishableKey: "pk_test_abc" };

describe("quoteSchema", () => {
  it("reads a purchase, whose `from` is null", () => {
    const parsed = quoteSchema.parse({ kind: "purchase", plan: plan("single-course", "one-course"), course, from: null, ...base });
    expect(parsed.kind).toBe("purchase");
    expect(parsed.from).toBeNull();
  });

  it("reads the Coupon applied, and a missing `auto` as false (the student's own code)", () => {
    const discounted = { ...base, discountHalalas: 800, totalHalalas: 7100 };
    const typed = quoteSchema.parse({ kind: "purchase", plan: plan("p", "one-course"), course, from: null, ...discounted, coupon: { code: "sara10", percentOff: 10, amountOffHalalas: null } });
    expect(typed.coupon).toMatchObject({ code: "sara10", percentOff: 10, auto: false });
    const automatic = quoteSchema.parse({ kind: "purchase", plan: plan("p", "one-course"), course, from: null, ...discounted, coupon: { code: "mine", percentOff: null, amountOffHalalas: 800, auto: true } });
    expect(automatic.coupon).toMatchObject({ code: "mine", amountOffHalalas: 800, auto: true });
  });

  it("reads an Upgrade with what the student holds, so the page can tell it from a purchase", () => {
    const parsed = quoteSchema.parse({ kind: "upgrade", plan: plan("all-courses", "all-courses"), course: null, from: { plan: plan("single-course", "one-course"), course }, ...base });
    expect(parsed.kind).toBe("upgrade");
    expect(parsed.from?.course?.code).toBe("CS101");
  });

  it("refuses a live key shape it does not know and a kind it has never heard of", () => {
    expect(quoteSchema.safeParse({ kind: "purchase", plan: plan("p", "one-course"), course, from: null, ...base, publishableKey: "sk_live_x" }).success).toBe(false);
    expect(quoteSchema.safeParse({ kind: "gift", plan: plan("p", "one-course"), course, from: null, ...base }).success).toBe(false);
  });
});

describe("paymentSchema", () => {
  const payment = { id: "6f1c2b0e-3a4d-4c55-9a8e-0b1c2d3e4f50", state: "refunded", kind: "upgrade", planId: "all-courses", courseId: null, fromPlanId: "single-course", fromCourseId: "cs101", totalHalalas: 7000, refundedHalalas: 7000, currency: "SAR", failureReason: null, reviewReason: "already_covered", createdAt: "2026-12-20T10:00:00.000Z", paidAt: "2026-12-20T10:01:00.000Z", refundedAt: "2026-12-21T09:00:00.000Z" };

  it("reads a refunded Upgrade", () => {
    expect(paymentSchema.parse(payment)).toMatchObject({ state: "refunded", kind: "upgrade", refundedHalalas: 7000, fromCourseId: "cs101" });
  });

  it("does not read a Payment the backend has not described in full", () => {
    const partial: Record<string, unknown> = { ...payment };
    delete partial.refundedAt;
    expect(paymentSchema.safeParse(partial).success).toBe(false);
  });
});
