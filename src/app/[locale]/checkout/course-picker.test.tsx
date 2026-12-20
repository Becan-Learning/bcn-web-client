// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../../../messages/en.json";
import ar from "../../../../messages/ar.json";
import { CoursePicker, type CourseOption } from "./course-picker";

const replace = vi.fn();
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ replace }),
  Link: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a>,
}));

const ksu = { id: "ksu", name: { ar: "جامعة الملك سعود", en: "King Saud University" } };
const kau = { id: "kau", name: { ar: "جامعة الملك عبدالعزيز", en: "King Abdulaziz University" } };
const option = (id: string, code: string, nameEn: string, nameAr: string, institution = ksu): CourseOption => ({ id, code, name: { ar: nameAr, en: nameEn }, institution, icon: "cube", tone: "lilac" });
const courses: CourseOption[] = [
  option("cs101", "CS 101", "Intro to CS", "مقدمة في علوم الحاسب"),
  option("math101", "MATH 101", "Calculus", "التفاضل والتكامل"),
  option("ee201", "EE 201", "Electric Circuits", "الدوائر الكهربائية", kau),
];
const setup = (props: Partial<Parameters<typeof CoursePicker>[0]> = {}, locale: "ar" | "en" = "en") =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <CoursePicker planId="lite" courses={courses} courseId={null} {...props} />
    </NextIntlClientProvider>,
  );
const t = en.Checkout.picker;
const rows = () => screen.queryAllByRole("button").filter((button) => button.closest("li"));
const rowNames = () => rows().map((row) => row.textContent);
afterEach(() => { cleanup(); replace.mockReset(); });

describe("a chosen Course", () => {
  it("is one row card with the icon, name, code and university, and an outlined Change button, with no list", () => {
    setup({ courseId: "math101" });
    expect(screen.getByText("Calculus")).toBeTruthy();
    expect(screen.getByText("MATH 101").getAttribute("dir")).toBe("ltr");
    expect(screen.getByText("King Saud University")).toBeTruthy();
    expect(screen.getByRole("button", { name: t.changeLabel.replace("{course}", "Calculus") })).toBeTruthy();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(rows()).toHaveLength(0);
  });

  it("shows the Course in the interface language", () => {
    setup({ courseId: "math101" }, "ar");
    expect(screen.getByText("التفاضل والتكامل")).toBeTruthy();
    expect(screen.getByText("جامعة الملك سعود")).toBeTruthy();
  });

  it("opens the picker in place on Change, with the focus in the search field", async () => {
    const user = userEvent.setup();
    setup({ courseId: "math101" });
    await user.click(screen.getByRole("button", { name: /Change course/ }));
    expect(document.activeElement).toBe(screen.getByRole("searchbox"));
    expect(rows().length).toBeGreaterThan(0);
  });

  it("closes again, with no navigation and the focus back on Change, when the same Course is picked", async () => {
    const user = userEvent.setup();
    setup({ courseId: "math101" });
    await user.click(screen.getByRole("button", { name: /Change course/ }));
    await user.click(screen.getByRole("button", { name: /^Calculus/ }));
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByRole("searchbox")).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: /Change course/ })));
  });

  it("offers a Keep button beside the search after Change, which closes the picker without navigating and returns the focus to Change", async () => {
    const user = userEvent.setup();
    setup({ courseId: "math101" });
    expect(screen.queryByRole("button", { name: /^Keep/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Change course/ }));
    const keep = screen.getByRole("button", { name: t.keep.replace("{course}", "Calculus") });
    expect(keep.parentElement).toBe(screen.getByRole("searchbox").closest("div")!.parentElement);
    await user.click(keep);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByRole("searchbox")).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: /Change course/ })));
  });

  it("keeps the Keep button when the search, the university filter or the row limit hide the Course's row", async () => {
    const user = userEvent.setup();
    setup({ courseId: "math101", institutionId: "kau" });
    await user.click(screen.getByRole("button", { name: /Change course/ }));
    await user.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.queryByRole("button", { name: /^Calculus/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: t.keep.replace("{course}", "Calculus") }));
    expect(screen.getByRole("button", { name: /Change course/ })).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("has no Keep button when no Course was chosen", () => {
    setup();
    expect(screen.queryByRole("button", { name: /^Keep|^ابقِ/ })).toBeNull();
  });

  it("navigates to another Course picked after Change", async () => {
    const user = userEvent.setup();
    setup({ courseId: "math101" });
    await user.click(screen.getByRole("button", { name: /Change course/ }));
    await user.click(screen.getByRole("button", { name: /Intro to CS/ }));
    expect(replace).toHaveBeenCalledWith("/checkout?plan=lite&course=cs101", { scroll: false });
  });
});

describe("choosing", () => {
  it("lists every Course as a button with its name, code and university, and moves to the same Plan with the chosen Course", async () => {
    const user = userEvent.setup();
    setup({ institutionId: null });
    expect(rows()).toHaveLength(3);
    const row = screen.getByRole("button", { name: /Calculus/ });
    expect(row.textContent).toContain("MATH 101");
    expect(row.textContent).toContain("King Saud University");
    await user.click(row);
    expect(replace).toHaveBeenCalledWith("/checkout?plan=lite&course=math101", { scroll: false });
  });

  it("carries the discount code, or the removal of it, to the new Course", async () => {
    const user = userEvent.setup();
    const view = setup({ coupon: { code: "sara10" } });
    await user.click(screen.getByRole("button", { name: /Intro to CS/ }));
    expect(replace).toHaveBeenCalledWith("/checkout?plan=lite&course=cs101&code=sara10", { scroll: false });
    view.unmount();
    setup({ coupon: { withoutCoupon: true } });
    await user.click(screen.getByRole("button", { name: /Intro to CS/ }));
    expect(replace).toHaveBeenLastCalledWith("/checkout?plan=lite&course=cs101&withoutCoupon=true", { scroll: false });
  });

  it("works from the keyboard: Tab reaches the field and every row, Enter chooses", async () => {
    const user = userEvent.setup();
    setup({ institutionId: null });
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("searchbox"));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
    await user.tab();
    expect(document.activeElement).toBe(rows()[0]);
    await user.tab();
    expect(document.activeElement).toBe(rows()[1]);
    await user.keyboard("{Enter}");
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace.mock.calls[0][0]).toMatch(/^\/checkout\?plan=lite&course=/);
  });

  it("marks the chosen row as loading while the page comes back, and keeps the others from being pressed", async () => {
    const user = userEvent.setup();
    replace.mockReturnValue(new Promise(() => {}));
    setup();
    await user.click(screen.getByRole("button", { name: /Intro to CS/ }));
    const row = screen.getByRole("button", { name: /Intro to CS/ });
    expect(row.getAttribute("aria-busy")).toBe("true");
    expect(within(row).getByRole("status").textContent).toBe(t.opening);
    expect((screen.getByRole("button", { name: /Calculus/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("searching", () => {
  it("filters as the student types, by the name in either language", async () => {
    const user = userEvent.setup();
    setup({ institutionId: null });
    await user.type(screen.getByRole("searchbox"), "calc");
    expect(rowNames()).toHaveLength(1);
    expect(rowNames()[0]).toContain("Calculus");
    await user.clear(screen.getByRole("searchbox"));
    await user.type(screen.getByRole("searchbox"), "الدوائر");
    expect(rowNames()[0]).toContain("Electric Circuits");
  });

  it("finds a code with or without its space", async () => {
    const user = userEvent.setup();
    setup({ institutionId: null });
    await user.type(screen.getByRole("searchbox"), "cs101");
    expect(rowNames()).toHaveLength(1);
    await user.clear(screen.getByRole("searchbox"));
    await user.type(screen.getByRole("searchbox"), "math 101");
    expect(rowNames()[0]).toContain("MATH 101");
  });

  it("says how many match", async () => {
    const user = userEvent.setup();
    setup({ institutionId: null });
    expect(screen.getByText("3 courses match your search")).toBeTruthy();
    await user.type(screen.getByRole("searchbox"), "calc");
    expect(screen.getByText("1 course matches your search")).toBeTruthy();
  });

  it("says so with the query when nothing matches, and links to the request page", async () => {
    const user = userEvent.setup();
    setup({ institutionId: null });
    await user.type(screen.getByRole("searchbox"), "zzz");
    expect(rows()).toHaveLength(0);
    expect(screen.getByText(/We couldn’t find a course called/).textContent).toContain("zzz");
    expect(screen.getByRole("link", { name: t.request }).getAttribute("href")).toBe("/request");
    expect(screen.getByText(t.noMatchBody)).toBeTruthy();
    expect(t.noMatchBody).not.toMatch(/we.ll add|tell us and/i);
    expect(ar.Checkout.picker.noMatchBody).not.toContain("بنضيفها");
  });
});

describe("the university filter", () => {
  it("is there when the list has more than one university, starts on the student's own, and can show all", async () => {
    const user = userEvent.setup();
    setup({ institutionId: "kau" });
    const select = screen.getByRole("combobox", { name: t.university }) as HTMLSelectElement;
    expect(select.value).toBe("kau");
    expect(rowNames()).toHaveLength(1);
    expect(rowNames()[0]).toContain("Electric Circuits");
    await user.selectOptions(select, "all");
    expect(rows()).toHaveLength(3);
    await user.selectOptions(select, "ksu");
    expect(rows()).toHaveLength(2);
  });

  it("starts on all universities when the student's own has no Course on offer", () => {
    setup({ institutionId: "other" });
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("all");
    expect(rows()).toHaveLength(3);
  });

  it("is hidden when there is only one university", () => {
    setup({ courses: courses.slice(0, 2), institutionId: "ksu" });
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

describe("the student's own Courses", () => {
  it("come first, under a label, then the rest under another", () => {
    setup({ institutionId: null, ownCourseIds: ["math101"] });
    expect(rowNames()[0]).toContain("Calculus");
    expect(screen.getByText(t.yourCourses)).toBeTruthy();
    expect(screen.getByText(t.otherCourses)).toBeTruthy();
    const own = screen.getByRole("list", { name: t.yourCourses });
    expect(within(own).getAllByRole("listitem")).toHaveLength(1);
  });

  it("have no label when there are none (their read failed, or they hold nothing)", () => {
    setup({ institutionId: null, ownCourseIds: [] });
    expect(screen.queryByText(t.yourCourses)).toBeNull();
    expect(screen.queryByText(t.otherCourses)).toBeNull();
    expect(rows()).toHaveLength(3);
  });

  it("are filtered like the others", async () => {
    const user = userEvent.setup();
    setup({ institutionId: null, ownCourseIds: ["math101"] });
    await user.type(screen.getByRole("searchbox"), "intro");
    expect(rowNames()).toHaveLength(1);
    expect(screen.queryByText(t.yourCourses)).toBeNull();
  });
});

describe("a long list", () => {
  const many = Array.from({ length: 40 }, (_, i) => option(`c${i}`, `C ${100 + i}`, `Course number ${i}`, `مادة ${i}`));

  it("shows a few rows, says how many match and to type to narrow, and never the whole list", () => {
    setup({ courses: many });
    expect(rows().filter((row) => row.textContent?.includes("Course number"))).toHaveLength(6);
    expect(screen.getByText("40 courses match your search")).toBeTruthy();
    expect(screen.getByText(t.narrow.replace("{shownLabel}", "6"))).toBeTruthy();
  });

  it("shows more in small steps up to a ceiling, then only asks to narrow", async () => {
    const user = userEvent.setup();
    setup({ courses: many });
    const more = () => screen.queryByRole("button", { name: t.showMore });
    await user.click(more()!);
    expect(rows().filter((row) => row.textContent?.includes("Course number"))).toHaveLength(12);
    for (let i = 0; i < 3; i++) await user.click(more()!);
    expect(rows().filter((row) => row.textContent?.includes("Course number"))).toHaveLength(30);
    expect(more()).toBeNull();
    expect(screen.getByText(t.narrow.replace("{shownLabel}", "30"))).toBeTruthy();
  });

  it("starts the list over from the top rows when the search changes", async () => {
    const user = userEvent.setup();
    setup({ courses: many });
    await user.click(screen.getByRole("button", { name: t.showMore }));
    await user.type(screen.getByRole("searchbox"), "Course number");
    expect(rows().filter((row) => row.textContent?.includes("Course number"))).toHaveLength(6);
  });

  it("has no line about narrowing when everything is shown", () => {
    setup();
    expect(screen.queryByText(/Type a course name or code/)).toBeNull();
    expect(screen.queryByRole("button", { name: t.showMore })).toBeNull();
  });
});

describe("no Course on offer", () => {
  it.each(["ar", "en"] as const)("says there is nothing to choose when no Course is published, in %s", (locale) => {
    setup({ courses: [] }, locale);
    expect(screen.getByText((locale === "ar" ? ar : en).Checkout.noCourses)).toBeTruthy();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });
});
