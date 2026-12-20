import { expect, it } from "vitest";
import { PLANS_COURSE_PARAM, plansHref } from "./course-param";

it("carries the Course id in the `course` query parameter", () => {
  expect(PLANS_COURSE_PARAM).toBe("course");
  expect(plansHref("cs101")).toBe("/plans?course=cs101");
});

it("encodes what it carries", () => {
  expect(new URL(plansHref("a&b=c"), "https://becan.test").searchParams.get(PLANS_COURSE_PARAM)).toBe("a&b=c");
});

it("builds the payment page's URL from the Plan and, when remembered, the Course", async () => {
  const { CHECKOUT_PLAN_PARAM, checkoutHref, signUpThenCheckoutHref } = await import("./course-param");
  expect(CHECKOUT_PLAN_PARAM).toBe("plan");
  expect(checkoutHref("single-course")).toBe("/checkout?plan=single-course");
  expect(checkoutHref("single-course", "cs101")).toBe("/checkout?plan=single-course&course=cs101");
  const url = new URL(checkoutHref("all-courses", "a&b=c"), "https://becan.test");
  expect(url.searchParams.get("plan")).toBe("all-courses");
  expect(url.searchParams.get(PLANS_COURSE_PARAM)).toBe("a&b=c");
  expect(signUpThenCheckoutHref("single-course", "cs101")).toBe(`/join?next=${encodeURIComponent("/checkout?plan=single-course&course=cs101")}`);
});

it("carries a discount code, or the refusal of every code, in the payment page's URL and through sign-up", async () => {
  const { checkoutHref, signUpThenCheckoutHref } = await import("./course-param");
  expect(checkoutHref("lite", "cs101", { code: "sara10" })).toBe("/checkout?plan=lite&course=cs101&code=sara10");
  expect(checkoutHref("all-courses", null, { code: "sara10" })).toBe("/checkout?plan=all-courses&code=sara10");
  expect(checkoutHref("lite", "cs101", { withoutCoupon: true })).toBe("/checkout?plan=lite&course=cs101&withoutCoupon=true");
  expect(checkoutHref("lite", "cs101", {})).toBe("/checkout?plan=lite&course=cs101");
  expect(signUpThenCheckoutHref("lite", null, { code: "sara10" })).toBe(`/join?next=${encodeURIComponent("/checkout?plan=lite&code=sara10")}`);
});
