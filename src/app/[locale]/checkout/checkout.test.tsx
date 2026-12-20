import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import { viewAll, viewFree, viewSingle } from "@/lib/plans/plan-fixtures.test-helper";
import type { PlanView } from "@/lib/plans/view";
import CheckoutPage from "./page";

const mocks = vi.hoisted(() => ({
  plans: vi.fn(),
  courses: vi.fn(),
  quote: vi.fn(),
  account: vi.fn(),
  locale: "ar" as "ar" | "en",
  notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
  redirect: vi.fn((target: unknown) => { throw new Error(`NEXT_REDIRECT ${JSON.stringify(target)}`); }),
}));
vi.mock("@/lib/plans/server", () => ({ getPlans: mocks.plans }));
vi.mock("@/lib/courses/server", () => ({ getCourses: mocks.courses }));
vi.mock("@/lib/checkout/server", () => ({ getQuote: mocks.quote }));
vi.mock("@/lib/auth/session", () => ({ getAccount: mocks.account }));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/i18n/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: "ar" | "en") => { mocks.locale = locale; },
  getTranslations: async (options: string | { locale: "ar" | "en"; namespace: string }) => {
    const locale = typeof options === "string" ? mocks.locale : options.locale;
    const namespace = typeof options === "string" ? options : options.namespace;
    return createTranslator({ locale, messages: locale === "ar" ? ar : en, namespace } as never);
  },
}));
vi.mock("@/components/becan/kit", () => ({
  PageShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Section: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  SiteHeader: () => null,
}));
/* The form and the picker are tested on their own; here only what the page hands them. */
vi.mock("./payment-form", () => ({
  PaymentForm: (props: Record<string, unknown>) => <div data-form={JSON.stringify(props)} />,
}));
vi.mock("./course-picker", () => ({
  CoursePicker: (props: Record<string, unknown>) => <div data-picker={JSON.stringify(props)} />,
}));
vi.mock("./covered-notice", () => ({ CoveredNotice: () => <p>COVERED</p> }));
vi.mock("@/components/becan/retry-button", () => ({ RetryButton: ({ label }: { label: string }) => <button>{label}</button> }));

const plans: PlanView[] = [
  { ...viewFree, name: { ar: "باقة مجانية", en: "Free plan" } },
  { ...viewSingle, id: "lite", name: { ar: "باقة لايت", en: "Lite plan" }, price: 79, comparePrice: 149 },
  { ...viewAll, name: { ar: "كل المواد", en: "All courses" } },
];
const course = (id: string, publishedChapterCount: number) => ({
  id, code: id.toUpperCase(), name: { ar: `مادة ${id}`, en: `Course ${id}` }, institution: { id: "ksu", name: { ar: "جامعة الملك سعود", en: "King Saud University" } },
  icon: "blocks", tone: "lilac", chapterCount: 3, publishedChapterCount,
});
const props = (locale: "ar" | "en", search: Record<string, string> = {}) => ({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(search) });
const textOf = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const attr = (html: string, name: string) => JSON.parse(html.match(new RegExp(`data-${name}="([^"]*)"`))![1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")) as Record<string, unknown>;
const formOf = (html: string) => attr(html, "form");
const pickerOf = (html: string) => attr(html, "picker");
const quoteFor = (over: Record<string, unknown> = {}) => ({
  ok: true,
  data: {
    kind: "purchase",
    from: null,
    plan: { id: "lite", name: { ar: "باقة لايت", en: "Lite plan" }, scope: "one-course" },
    course: { id: "math101", code: "MATH101", name: { ar: "حساب", en: "Calculus" } },
    priceHalalas: 7900,
    comparePriceHalalas: 14900,
    totalHalalas: 7900,
    currency: "SAR",
    publishableKey: "pk_test_abc",
    ...over,
  },
});
const refused = (status: number, code: string) => ({ ok: false, kind: "http", status, code });
const render = async (locale: "ar" | "en", search: Record<string, string>) => renderToStaticMarkup(await CheckoutPage(props(locale, search)));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.plans.mockResolvedValue({ ok: true, plans });
  mocks.courses.mockResolvedValue({ ok: true, data: [course("cs101", 3), course("math101", 2), course("draft", 0)] });
  mocks.account.mockResolvedValue({ user: { email: "sara@example.com" } });
});

describe("checkout page", () => {
  it.each(["ar", "en"] as const)("shows the Plan, the Course, the quote's price with the struck-through price, the finals line and VAT in %s", async (locale) => {
    mocks.quote.mockResolvedValue(quoteFor());
    const messages = locale === "ar" ? ar : en;
    const html = await render(locale, { plan: "lite", course: "math101" });
    const text = textOf(html);
    expect(text).toContain(locale === "ar" ? "باقة لايت" : "Lite plan");
    expect(text).toContain(locale === "ar" ? "المادة: حساب" : "Course: Calculus");
    expect(text).toContain(messages.PlanCard.untilFinals);
    expect(text).toContain(messages.PlanCard.vatIncluded);
    expect(html).toContain("<del");
    expect(text).toContain(locale === "ar" ? "149 ريال" : "SAR 149");
    expect(text).toContain("79");
  });

  it("reads the quote for the Plan and the chosen Course, and builds the form from it alone", async () => {
    mocks.quote.mockResolvedValue(quoteFor());
    const html = await render("en", { plan: "lite", course: "math101" });
    expect(mocks.quote).toHaveBeenCalledWith("lite", "math101");
    const form = formOf(html);
    expect(form.language).toBe("en");
    expect(form.quote).toMatchObject({ totalHalalas: 7900, publishableKey: "pk_test_abc" });
  });

  it("shows the quote's total, not the Plan list's price", async () => {
    mocks.quote.mockResolvedValue(quoteFor({ totalHalalas: 6900, priceHalalas: 7900 }));
    const text = textOf(await render("en", { plan: "lite", course: "math101" }));
    expect(text).toContain("69");
    expect(text).not.toMatch(/\b79\b/);
  });

  it("offers the published Courses for Single course and preselects the remembered one", async () => {
    mocks.quote.mockResolvedValue(quoteFor());
    const picker = pickerOf(await render("ar", { plan: "lite", course: "math101" }));
    expect((picker.courses as { id: string }[]).map((option) => option.id)).toEqual(["cs101", "math101"]);
    expect(picker).toMatchObject({ courseId: "math101", planId: "lite" });
    expect((picker.courses as { name: string }[])[0].name).toBe("مادة cs101");
  });

  it.each([["an unknown Course", "gold"], ["an unpublished Course", "draft"], ["no Course", ""]])("asks for the Course and reads no quote for %s", async (_name, remembered) => {
    const html = await render("ar", { plan: "lite", ...(remembered ? { course: remembered } : {}) });
    expect(pickerOf(html).courseId).toBeNull();
    expect(mocks.quote).not.toHaveBeenCalled();
    expect(html).not.toContain("data-form");
    expect(textOf(html)).toContain(ar.Checkout.chooseCourseFirst);
  });

  it("asks for no Course for All courses and does not read the catalog", async () => {
    mocks.quote.mockResolvedValue(quoteFor({ plan: { id: "all-courses", name: { ar: "كل المواد", en: "All courses" }, scope: "all-courses" }, course: null }));
    const html = await render("ar", { plan: "all-courses", course: "cs101" });
    expect(mocks.courses).not.toHaveBeenCalled();
    expect(mocks.quote).toHaveBeenCalledWith("all-courses", null);
    expect(html).not.toContain("data-picker");
    expect(formOf(html)).toBeTruthy();
  });

  it.each([["already on a paid Plan", "ALREADY_COVERED"], ["an Admin", "NOTHING_TO_BUY"]])("tells a student who already has what the page sells (%s), with no price and no form", async (_name, code) => {
    mocks.quote.mockResolvedValue(refused(409, code));
    const html = await render("ar", { plan: "lite", course: "math101" });
    expect(textOf(html)).toContain("COVERED");
    expect(html).not.toContain("data-form");
    expect(html).not.toContain("<del");
  });

  describe("an Upgrade (a Single course student opening All courses)", () => {
    const upgradeQuote = (over: Record<string, unknown> = {}) => quoteFor({
      kind: "upgrade",
      plan: { id: "all-courses", name: { ar: "كل المواد", en: "All courses" }, scope: "all-courses" },
      course: null,
      from: { plan: { id: "lite", name: { ar: "باقة لايت", en: "Lite plan" }, scope: "one-course" }, course: { id: "math101", code: "MATH101", name: { ar: "حساب", en: "Calculus" } } },
      priceHalalas: 7000, totalHalalas: 7000, comparePriceHalalas: null,
      ...over,
    });

    it.each(["ar", "en"] as const)("shows what the student holds, the difference from the quote as the total, and that the questions carry over, in %s", async (locale) => {
      mocks.quote.mockResolvedValue(upgradeQuote());
      const messages = locale === "ar" ? ar : en;
      const html = await render(locale, { plan: "all-courses" });
      const text = textOf(html);
      expect(mocks.quote).toHaveBeenCalledWith("all-courses", null);
      expect(text).toContain(messages.Checkout.upgrade.label);
      expect(text).toContain(locale === "ar" ? "كل المواد" : "All courses");
      expect(text).toContain(locale === "ar" ? "عندك الحين: باقة لايت، والمادة: حساب" : "You have now: Lite plan, course: Calculus");
      expect(text).toContain(locale === "ar" ? "70 ريال" : "SAR 70");
      expect(text).toContain(messages.Checkout.upgrade.carryOver);
      expect(text).toContain(messages.PlanCard.untilFinals);
      expect(text).toContain(messages.PlanCard.vatIncluded);
    });

    it("takes the price from the quote alone, with no struck-through price and no Plan price in sight", async () => {
      mocks.quote.mockResolvedValue(upgradeQuote({ priceHalalas: 7050, totalHalalas: 7050 }));
      const html = await render("en", { plan: "all-courses" });
      expect(textOf(html)).toContain("SAR 70.50");
      expect(html).not.toContain("<del");
      /* All courses' own price in the Plan list (99) is not on the page. */
      expect(textOf(html)).not.toContain("99");
    });

    it("builds the payment form from the quote, with no Course picker, so the form starts the Upgrade with the quote's Plan and no Course", async () => {
      mocks.quote.mockResolvedValue(upgradeQuote());
      const html = await render("ar", { plan: "all-courses", course: "cs101" });
      expect(html).not.toContain("data-picker");
      expect(mocks.courses).not.toHaveBeenCalled();
      const form = formOf(html) as { quote: { kind: string; plan: { id: string }; course: unknown; totalHalalas: number }; language: string };
      expect(form.quote).toMatchObject({ kind: "upgrade", plan: { id: "all-courses" }, course: null, totalHalalas: 7000 });
    });

    it("leaves a purchase's summary alone: no 'holds' line, no carry-over line", async () => {
      mocks.quote.mockResolvedValue(quoteFor());
      const text = textOf(await render("ar", { plan: "lite", course: "math101" }));
      expect(text).not.toContain(ar.Checkout.upgrade.carryOver);
      expect(text).not.toContain("عندك الحين");
    });

    it("shows nothing to buy for a student the backend says is covered (a second Upgrade, or the difference under 1 SAR)", async () => {
      mocks.quote.mockResolvedValue(refused(409, "NOTHING_TO_BUY"));
      const html = await render("en", { plan: "all-courses" });
      expect(textOf(html)).toContain("COVERED");
      expect(html).not.toContain("data-form");
    });
  });

  it.each([["PLAN_NOT_AVAILABLE", 409], ["PLAN_NOT_FOUND", 404], ["PLAN_NOT_PAID", 409]])("returns not found when the backend says %s", async (code, status) => {
    mocks.quote.mockResolvedValue(refused(status, code));
    await expect(CheckoutPage(props("ar", { plan: "lite", course: "math101" }))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it.each([["an outage", { ok: false, kind: "network" }], ["a 5xx", refused(502, "PAYMENT_GATEWAY_FAILED")], ["an answer it has no words for", refused(400, "VALIDATION_ERROR")]])("shows the error card with a retry, never a 404, on %s", async (_name, result) => {
    mocks.quote.mockResolvedValue(result);
    const text = textOf(await render("en", { plan: "lite", course: "math101" }));
    expect(text).toContain(en.Checkout.errorTitle);
    expect(text).toContain(en.Checkout.retry);
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("sends a student whose session ended between the account read and the quote to sign in, back to this page", async () => {
    mocks.quote.mockResolvedValue(refused(401, "UNAUTHORIZED"));
    await expect(CheckoutPage(props("ar", { plan: "lite", course: "math101" }))).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith({ locale: "ar", href: `/sign-in?next=${encodeURIComponent("/checkout?plan=lite&course=math101")}` });
  });
});

describe("checkout page access", () => {
  it.each([["an unknown Plan", { plan: "gold" }], ["the Free Plan", { plan: "free" }], ["no Plan", {}]])("returns not found for %s", async (_name, search) => {
    await expect(CheckoutPage(props("ar", search))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("returns not found for a paid Plan the endpoint no longer lists", async () => {
    mocks.plans.mockResolvedValue({ ok: true, plans: [plans[0], plans[2]] });
    await expect(CheckoutPage(props("ar", { plan: "lite" }))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it.each(["ar", "en"] as const)("sends a guest to sign up and back to the same Plan and Course in %s", async (locale) => {
    mocks.account.mockResolvedValue(null);
    await expect(CheckoutPage(props(locale, { plan: "lite", course: "cs101" }))).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith({ locale, href: `/join?next=${encodeURIComponent("/checkout?plan=lite&course=cs101")}` });
  });

  it("sends a guest back to the Plan alone when no Course was remembered", async () => {
    mocks.account.mockResolvedValue(null);
    await expect(CheckoutPage(props("ar", { plan: "all-courses" }))).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith({ locale: "ar", href: `/join?next=${encodeURIComponent("/checkout?plan=all-courses")}` });
  });

  it("gives a guest a 404 for the Free Plan, not a sign-up", async () => {
    mocks.account.mockResolvedValue(null);
    await expect(CheckoutPage(props("ar", { plan: "free" }))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it.each(["ar", "en"] as const)("shows an error with a retry, not a 404, when the plans cannot be read in %s", async (locale) => {
    mocks.plans.mockResolvedValue({ ok: false });
    const text = textOf(await render(locale, { plan: "lite" }));
    const messages = (locale === "ar" ? ar : en).Checkout;
    expect(text).toContain(messages.errorTitle);
    expect(text).toContain(messages.retry);
    expect(mocks.notFound).not.toHaveBeenCalled();
  });
});
