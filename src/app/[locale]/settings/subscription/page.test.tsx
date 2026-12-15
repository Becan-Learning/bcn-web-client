import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createFormatter, createTranslator } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../../messages/ar.json";
import en from "../../../../../messages/en.json";
import type { Allowance } from "@/lib/allowance/schema";
import type { BackendResult } from "@/lib/backend/read-backend";
import type { PlanView } from "@/lib/plans/view";
import SubscriptionPage, { generateMetadata } from "./page";
import { RetryButton } from "@/components/becan/retry-button";

const backend = vi.hoisted(() => ({ allowance: vi.fn(), plans: vi.fn(), account: vi.fn(), refresh: vi.fn(), locale: "ar" as "ar" | "en" }));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh: backend.refresh }),
  Link: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a>,
}));
vi.mock("@/lib/plans/server", () => ({ getPlans: backend.plans }));
vi.mock("./paid-plan-panel", () => ({
  PaidPlanPanel: (props: unknown) => <div data-paid-panel={JSON.stringify(props)} />,
}));
vi.mock("@/lib/allowance/server", () => ({ getAllowance: backend.allowance }));
vi.mock("@/lib/auth/session", () => ({ requireAccount: backend.account }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: "ar" | "en") => { backend.locale = locale; },
  getTranslations: async (options: string | { locale: "ar" | "en"; namespace: "Settings.Subscription" }) => {
    const locale = typeof options === "string" ? backend.locale : options.locale;
    return createTranslator({ locale, messages: locale === "ar" ? ar : en, namespace: "Settings.Subscription" });
  },
  getFormatter: async ({ locale }: { locale: "ar" | "en" }) => createFormatter({ locale, timeZone: "UTC" }),
}));
vi.mock("../shell", () => ({
  SettingsShell: ({ title, lede, children }: { title: string; lede?: string; children: ReactNode }) => <main><h1>{title}</h1>{lede ? <p>{lede}</p> : null}{children}</main>,
  SettingsCard: ({ title, children }: { title?: string; children: ReactNode }) => <section>{title ? <h2>{title}</h2> : null}{children}</section>,
}));

const plansList: PlanView[] = [
  { id: "free", name: { ar: "باقة مجانية", en: "Free plan" }, price: 0, minutes: 60, hours: 1, courses: 1, sessions: 6, badge: null, featured: false },
  { id: "lite", name: { ar: "باقة لايت", en: "Lite plan" }, price: 90, minutes: 250, hours: 4, courses: null, sessions: 25, badge: null, featured: true },
];

const allowance: Allowance = {
  unlimited: false,
  plan: { id: "free", name: { ar: "الباقة المجانية", en: "Free plan" } },
  period: { start: "2026-10-01T00:00:00Z", end: "2026-10-31T00:00:00Z" },
  limits: { sessions: 6, seconds: 3600, enrollments: 1, sessionSeconds: 1800, minStartSeconds: 180 },
  usage: { sessions: 4, seconds: 2280, enrollments: 1 },
};

function props(locale: "ar" | "en", searchParams: Record<string, string> = {}) {
  return { params: Promise.resolve({ locale }), searchParams: Promise.resolve(searchParams) };
}
async function render(locale: "ar" | "en", result: BackendResult<Allowance>, searchParams = {}) {
  backend.allowance.mockResolvedValue(result);
  return renderToStaticMarkup(await SubscriptionPage(props(locale, searchParams)));
}
const textOf = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'");

beforeEach(() => {
  vi.clearAllMocks();
  backend.locale = "ar";
  backend.account.mockResolvedValue({ user: { name: "Student" } });
  backend.plans.mockResolvedValue({ ok: true, plans: plansList });
});

describe("Plan page", () => {
  it.each(["ar", "en"] as const)("links a Free student to upgrade and compare plans in %s", async (locale) => {
    const messages = (locale === "ar" ? ar : en).Settings.Subscription;
    const html = await render(locale, { ok: true, data: allowance });
    const text = textOf(html);
    expect(text).toContain(messages.upgrade);
    expect(text).toContain(messages.compare);
    expect(html.match(/href="\/plans"/g)).toHaveLength(2);
    expect(html).not.toContain("data-paid-panel");
  });

  it.each(["ar", "en"] as const)("shows the paid blocks only when the current Plan has a price in %s", async (locale) => {
    const paid = { ...allowance, plan: { id: "lite", name: { ar: "باقة لايت", en: "Lite plan" } } };
    const html = await render(locale, { ok: true, data: paid });
    const panel = JSON.parse(html.match(/data-paid-panel="([^"]*)"/)![1].replaceAll("&quot;", '"'));
    expect(panel).toEqual({ plan: { name: plansList[1].name, priceLabel: "90" }, renewsOn: expect.stringContaining("2026") });
    const messages = (locale === "ar" ? ar : en).Settings.Subscription;
    expect(textOf(html)).toContain(messages.compare);
    expect(textOf(html)).not.toContain(messages.upgrade);
  });

  it.each([
    ["the plans request fails", { ok: false }],
    ["the Plan is not listed", { ok: true, plans: [plansList[0]] }],
  ])("hides the paid blocks when %s", async (_name, plans) => {
    backend.plans.mockResolvedValue(plans);
    const paid = { ...allowance, plan: { id: "lite", name: { ar: "باقة لايت", en: "Lite plan" } } };
    expect(await render("ar", { ok: true, data: paid })).not.toContain("data-paid-panel");
  });

  it.each(["ar", "en"] as const)("shows real usage, the localized plan and renewal in %s with Latin digits", async (locale) => {
    const messages = (locale === "ar" ? ar : en).Settings.Subscription;
    const html = await render(locale, { ok: true, data: allowance });
    const text = textOf(html);
    expect(text).toContain(messages.lede);
    expect(html).toContain(`<p class="text-sm leading-base text-ink-2">${messages.minutesLeft}</p>`);
    expect(html).not.toContain("<h2");
    expect(html).toMatch(/class="[^"]*text-4xl leading-none[^"]*tracking-tight/);
    expect(html).not.toContain("md:text-5xl");
    expect(text).not.toContain(locale === "ar" ? "ما تقدر تبدأ حصة جديدة" : "You can't start a new session");
    expect(text).toContain("22");
    expect(text).toContain(locale === "ar" ? "4 من 6" : "4 of 6");
    expect(text).toContain(locale === "ar" ? "38 من 60" : "38 of 60");
    expect(text).toContain(locale === "ar" ? "1 من 1" : "1 of 1");
    expect(text).toContain(allowance.plan.name[locale]);
    expect(text).toContain("31");
    expect(text).toContain("2026");
    expect(text).toContain(locale === "ar" ? "أكتوبر" : "October");
    expect(text).not.toMatch(/[٠-٩]/);
    const ordered = [messages.minutesLeft, messages.sessions, messages.minutesUsed, messages.courses, allowance.plan.name[locale]];
    const positions = ordered.map((label) => text.indexOf(label));
    expect(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1]))).toBe(true);
    expect(html).not.toMatch(/<button|ريال|SAR|وسيلة الدفع|Payment method|Cancel|إلغاء|data-paid-panel/);
    expect(backend.account).toHaveBeenCalledWith(locale, "/settings/subscription");
    expect(backend.allowance).toHaveBeenCalledOnce();
    expect((await generateMetadata(props(locale))).title).toBe(messages.metadataTitle);
  });

  it.each(["ar", "en"] as const)("shows unlimited usage without a denominator in %s", async (locale) => {
    const data = { ...allowance, limits: { ...allowance.limits, sessions: null, seconds: null, enrollments: null } };
    const html = await render(locale, { ok: true, data });
    expect(textOf(html)).toContain((locale === "ar" ? ar : en).Settings.Subscription.unlimited);
    expect(html).toMatch(/<dd[^>]*>4<\/dd>/);
    expect(html).toMatch(/<dd[^>]*>38<\/dd>/);
    expect(html).toMatch(/<dd[^>]*>1<\/dd>/);
    const usageText = textOf(html.slice(html.indexOf("<dl"), html.indexOf("</dl>")));
    expect(usageText).not.toMatch(/ من | of |null|NaN|Infinity/);
  });

  it.each(["network", "http", "invalid"] as const)("renders translated %s errors without invented numbers", async (kind) => {
    for (const locale of ["ar", "en"] as const) {
      const html = await render(locale, { ok: false, kind });
      const messages = (locale === "ar" ? ar : en).Settings.Subscription;
      expect(textOf(html)).toContain(messages.errorTitle);
      expect(textOf(html)).toContain(messages.errorBody);
      expect(textOf(html)).toContain(messages.lede);
      expect(html).not.toContain('role="alert"');
      expect(html).toMatch(/<section>.*<button[^>]*>.*<\/button>.*<\/section>/);
      expect(textOf(html)).toContain(messages.retry);
      expect(html).toContain("min-h-11 items-center rounded-pill border border-line");
      expect(html).not.toMatch(/amber|pressable/);
      expect(textOf(html)).not.toMatch(/[0-9٠-٩]/);
      expect(textOf(html)).not.toContain(allowance.plan.name[locale]);
      expect(html).not.toContain("<dl");
    }
  });

  it("refreshes the page when retry is clicked", () => {
    const button = RetryButton({ label: en.Settings.Subscription.retry });
    button.props.onClick();
    expect(backend.refresh).toHaveBeenCalledOnce();
  });

  it.each(["ar", "en"] as const)("keeps rounded used and remaining minutes consistent in %s", async (locale) => {
    const data = { ...allowance, usage: { ...allowance.usage, seconds: 2290 } };
    const html = await render(locale, { ok: true, data });
    expect(textOf(html)).toContain(locale === "ar" ? "39 من 60" : "39 of 60");
    expect(html).toMatch(/<p[^>]*tabular-nums[^>]*>21<\/p>/);

    const unlimited = { ...data, limits: { ...data.limits, seconds: null } };
    expect(await render(locale, { ok: true, data: unlimited })).toMatch(/<dd[^>]*>39<\/dd>/);
  });

  it.each(["ar", "en"] as const)("shows a quiet renewal notice when sessions or minutes are exhausted in %s", async (locale) => {
    for (const [sessions, seconds] of [[6, 2280], [4, 3421], [4, 3600]]) {
      const data = { ...allowance, usage: { ...allowance.usage, sessions, seconds } };
      const html = await render(locale, { ok: true, data });
      const text = textOf(html);
      const notice = locale === "ar" ? "ما تقدر تبدأ حصة جديدة قبل 31 أكتوبر 2026" : "You can't start a new session before October 31, 2026";
      expect(text).toContain(notice);
      expect(html).toMatch(/tabular-nums[^>]*>\d+<\/p><p class="mt-3 text-sm leading-base text-ink-2">/);
      expect(html).not.toMatch(/<button|text-error|amber/);
    }
  });

  it.each(["ar", "en"] as const)("uses the Riyadh date when the renewal crosses midnight in %s", async (locale) => {
    const data = { ...allowance, period: { ...allowance.period, end: "2026-10-30T22:00:00Z" } };
    const text = textOf(await render(locale, { ok: true, data }));
    expect(text).toContain(locale === "ar" ? "تتجدد حدود استخدامك في 31 أكتوبر 2026" : "Your usage limits renew on October 31, 2026");
  });

  it("ignores the old canceled preview", async () => {
    const result = { ok: true, data: allowance } as const;
    expect(await render("ar", result, { s: "canceled" })).toBe(await render("ar", result));
  });

  it("reads and displays the current response each time", async () => {
    const data = { ...allowance, usage: { sessions: 5, seconds: 3000, enrollments: 0 } };
    const text = textOf(await render("en", { ok: true, data }));
    expect(text).toContain("10");
    expect(text).toContain("5 of 6");
    expect(text).toContain("50 of 60");
    expect(text).toContain("0 of 1");
    expect(text).not.toContain("38 of 60");
  });

  it("lets the sign-in redirect win, with no unhandled rejection from the reads it abandoned", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const redirectError = new Error("Redirect to sign in");
      backend.account.mockRejectedValueOnce(redirectError);
      backend.allowance.mockRejectedValueOnce(new Error("allowance read broke"));
      await expect(SubscriptionPage(props("ar"))).rejects.toBe(redirectError);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("starts the Account, allowance and plans reads together instead of one after another", async () => {
    const pending = { account: Promise.withResolvers<unknown>(), allowance: Promise.withResolvers<unknown>(), plans: Promise.withResolvers<unknown>() };
    backend.account.mockReturnValue(pending.account.promise);
    backend.allowance.mockReturnValue(pending.allowance.promise);
    backend.plans.mockReturnValue(pending.plans.promise);
    const page = SubscriptionPage(props("ar"));
    await vi.waitFor(() => {
      expect(backend.account).toHaveBeenCalledOnce();
      expect(backend.allowance).toHaveBeenCalledOnce();
      expect(backend.plans).toHaveBeenCalledOnce();
    });
    pending.account.resolve({ user: { name: "Student" } });
    pending.allowance.resolve({ ok: true, data: allowance });
    pending.plans.resolve({ ok: true, plans: plansList });
    expect(textOf(renderToStaticMarkup(await page))).toContain(ar.Settings.Subscription.minutesLeft);
  });
});
