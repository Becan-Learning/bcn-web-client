// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../../../messages/en.json";
import ar from "../../../../messages/ar.json";
import { CoursePicker, type CourseOption } from "./course-picker";

const replace = vi.fn();
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ replace }), Link: () => null }));

const courses: CourseOption[] = [
  { id: "cs101", name: "Intro to CS", code: "CS101", institution: "King Saud University" },
  { id: "math101", name: "Calculus", code: "MATH 101", institution: "King Saud University" },
];
const setup = (props: Partial<Parameters<typeof CoursePicker>[0]> = {}, locale: "ar" | "en" = "en") =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <CoursePicker planId="lite" courses={courses} courseId={null} {...props} />
    </NextIntlClientProvider>,
  );
afterEach(() => { cleanup(); replace.mockReset(); });

describe("CoursePicker", () => {
  it("lists the Courses with their institution and preselects the chosen one", () => {
    setup({ courseId: "math101" });
    const select = screen.getByRole("combobox", { name: new RegExp(en.Checkout.courseLabel) }) as HTMLSelectElement;
    expect(select.value).toBe("math101");
    expect(Array.from(select.options).map((option) => option.text)).toEqual([en.Checkout.coursePlaceholder, "Intro to CS · King Saud University", "Calculus · King Saud University"]);
  });

  it("moves to the same Plan with the chosen Course, so the quote is read for that Course", async () => {
    const user = userEvent.setup();
    setup();
    await user.selectOptions(screen.getByRole("combobox"), "cs101");
    expect(replace).toHaveBeenCalledWith("/checkout?plan=lite&course=cs101", { scroll: false });
  });

  it("carries the discount code, or the removal of it, to the new Course", async () => {
    const user = userEvent.setup();
    const view = setup({ coupon: { code: "sara10" } });
    await user.selectOptions(screen.getByRole("combobox"), "cs101");
    expect(replace).toHaveBeenCalledWith("/checkout?plan=lite&course=cs101&code=sara10", { scroll: false });
    view.unmount();
    setup({ coupon: { withoutCoupon: true } });
    await user.selectOptions(screen.getByRole("combobox"), "cs101");
    expect(replace).toHaveBeenLastCalledWith("/checkout?plan=lite&course=cs101&withoutCoupon=true", { scroll: false });
  });

  it("does nothing for the empty choice", async () => {
    const user = userEvent.setup();
    setup({ courseId: "cs101" });
    await user.selectOptions(screen.getByRole("combobox"), "");
    expect(replace).not.toHaveBeenCalled();
  });

  it.each(["ar", "en"] as const)("says there is nothing to choose when no Course is published, in %s", (locale) => {
    setup({ courses: [] }, locale);
    expect(screen.getByText((locale === "ar" ? ar : en).Checkout.noCourses)).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
