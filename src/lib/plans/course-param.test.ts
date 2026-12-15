import { expect, it } from "vitest";
import { PLANS_COURSE_PARAM, plansHref } from "./course-param";

it("carries the Course id in the `course` query parameter", () => {
  expect(PLANS_COURSE_PARAM).toBe("course");
  expect(plansHref("cs101")).toBe("/plans?course=cs101");
});

it("encodes what it carries", () => {
  expect(new URL(plansHref("a&b=c"), "https://becan.test").searchParams.get(PLANS_COURSE_PARAM)).toBe("a&b=c");
});
