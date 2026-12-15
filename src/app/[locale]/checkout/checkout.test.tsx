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
  account: vi.fn(),
  locale: "ar" as "ar" | "en",
  notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
  redirect: vi.fn((target: unknown) => { throw new Error(`NEXT_REDIRECT ${JSON.stringify(target)}`); }),
}));
vi.mock("@/lib/plans/server", () => ({ getPlans: mocks.plans }));
vi.mock("@/lib/courses/server", () => ({ getCourses: mocks.courses }));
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
vi.mock("./payment-panel", () => ({
  PaymentPanel: (props: Record<string, unknown>) => <div data-panel={JSON.stringify(props)} />,
}));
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
const panelOf = (html: string) => JSON.parse(html.match(/data-panel="([^"]*)"/)![1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")) as Record<string, unknown>;
const render = async (locale: "ar" | "en", search: Record<string, string>) => renderToStaticMarkup(await CheckoutPage(props(locale, search)));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.plans.mockResolvedValue({ ok: true, plans });
  mocks.courses.mockResolvedValue({ ok: true, data: [course("cs101", 3), course("math101", 2), course("draft", 0)] });
  mocks.account.mockResolvedValue({ user: { email: "sara@example.com" } });
});

describe("checkout page", () => {
  it.each(["ar", "en"] as const)("shows the Plan, the price with the struck-through price, the finals line and VAT in %s", async (locale) => {
    const messages = locale === "ar" ? ar : en;
    const html = await render(locale, { plan: "lite" });
    const text = textOf(html);
    expect(text).toContain(locale === "ar" ? "باقة لايت" : "Lite plan");
    expect(text).toContain(messages.PlanCard.untilFinals);
    expect(text).toContain(messages.PlanCard.vatIncluded);
    expect(html).toContain("<del");
    expect(text).toContain(locale === "ar" ? "149 ريال" : "SAR 149");
    expect(text).toContain("79");
    expect(panelOf(html).amount).toBe(locale === "ar" ? "79 ريال" : "SAR 79");
  });

  it("hands the panel the Account's email and the Plan's name", async () => {
    const panel = panelOf(await render("en", { plan: "lite" }));
    expect(panel).toMatchObject({ email: "sara@example.com", planName: "Lite plan", needsCourse: true });
  });

  it("offers the published Courses for Single course and preselects the remembered one", async () => {
    const panel = panelOf(await render("ar", { plan: "lite", course: "math101" }));
    expect((panel.courses as { id: string }[]).map((option) => option.id)).toEqual(["cs101", "math101"]);
    expect(panel.initialCourseId).toBe("math101");
    expect((panel.courses as { name: string }[])[0].name).toBe("مادة cs101");
  });

  it.each([["an unknown Course", "gold"], ["an unpublished Course", "draft"]])("leaves the Course unchosen for %s", async (_name, remembered) => {
    expect(panelOf(await render("ar", { plan: "lite", course: remembered })).initialCourseId).toBeNull();
  });

  it("asks for no Course for All courses and does not read the catalog", async () => {
    const panel = panelOf(await render("ar", { plan: "all-courses", course: "cs101" }));
    expect(panel).toMatchObject({ needsCourse: false, courses: [], initialCourseId: null });
    expect(mocks.courses).not.toHaveBeenCalled();
  });

  it("renders the normal page for All courses whatever the student holds", async () => {
    expect(textOf(await render("en", { plan: "all-courses" }))).toContain("All courses");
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
