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
  plan: { id: "free", name: { ar: "الباقة المجانية", en: "Free plan" }, scope: "free-chapter", courseId: null, termEndsOn: null },
  period: { start: "2026-10-01T00:00:00Z", end: "2026-10-31T00:00:00Z" },
  liveAnswers: { cap: 10, used: 3, left: 7, countShown: true, warnAt: 3, resetsAt: "2026-10-31T00:00:00Z" },
};
const liteAllowance: Allowance = { ...allowance, plan: { id: "lite", name: { ar: "باقة لايت", en: "Lite plan" }, scope: "one-course", courseId: "math-101", termEndsOn: "2027-01-20" } };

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
    const html = await render(locale, { ok: true, data: liteAllowance });
    const panel = JSON.parse(html.match(/data-paid-panel="([^"]*)"/)![1].replaceAll("&quot;", '"'));
    expect(panel).toEqual({ plan: { name: plansList[1].name, priceLabel: "90" }, renewsOn: expect.stringContaining("2027") });
    const messages = (locale === "ar" ? ar : en).Settings.Subscription;
    expect(textOf(html)).toContain(messages.compare);
    expect(textOf(html)).not.toContain(messages.upgrade);
  });

  it.each([
    ["the plans request fails", { ok: false }],
    ["the Plan is not listed", { ok: true, plans: [plansList[0]] }],
  ])("hides the paid blocks when %s", async (_name, plans) => {
    backend.plans.mockResolvedValue(plans);
    expect(await render("ar", { ok: true, data: liteAllowance })).not.toContain("data-paid-panel");
  });

  it.each(["ar", "en"] as const)("shows the plan, what it opens and, for a Term end, the date, with Latin digits and no minutes or counts in %s", async (locale) => {
    const messages = (locale === "ar" ? ar : en).Settings.Subscription;
    const html = await render(locale, { ok: true, data: liteAllowance });
    const text = textOf(html);
    expect(text).toContain(messages.lede);
    expect(text).toContain(liteAllowance.plan.name[locale]);
    expect(text).toContain(messages.scope["one-course"]);
    expect(text).toContain(locale === "ar" ? "باقتك شغّالة حتى 20 يناير 2027" : "Your plan runs until January 20, 2027");
    expect(html).toMatch(/class="[^"]*text-4xl leading-none[^"]*tracking-tight/);
    expect(html).not.toContain("<h2");
    expect(text).not.toMatch(/[٠-٩]/);
    expect(html).not.toContain("<dl");
    expect(text).not.toMatch(/دقيق|minute|حص[ةص]|session/i);
    expect(backend.account).toHaveBeenCalledWith(locale, "/settings/subscription");
    expect(backend.allowance).toHaveBeenCalledOnce();
    expect((await generateMetadata(props(locale))).title).toBe(messages.metadataTitle);
  });

  it.each([
    ["free-chapter", allowance],
    ["all-courses", { ...liteAllowance, plan: { ...liteAllowance.plan, scope: "all-courses" as const, courseId: null } }],
  ])("says what the %s scope opens, and shows no end date for Free", async (scope, data) => {
    const text = textOf(await render("en", { ok: true, data }));
    expect(text).toContain(en.Settings.Subscription.scope[scope as "free-chapter" | "all-courses"]);
    if (scope === "free-chapter") expect(text).not.toContain("runs until");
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

  it("ignores the old canceled preview", async () => {
    const result = { ok: true, data: allowance } as const;
    expect(await render("ar", result, { s: "canceled" })).toBe(await render("ar", result));
  });

  it("reads and displays the current response each time", async () => {
    expect(textOf(await render("en", { ok: true, data: liteAllowance }))).toContain("Lite plan");
    const text = textOf(await render("en", { ok: true, data: allowance }));
    expect(text).toContain("Free plan");
    expect(text).not.toContain("Lite plan");
    expect(backend.allowance).toHaveBeenCalledTimes(2);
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
    expect(textOf(renderToStaticMarkup(await page))).toContain(ar.Settings.Subscription.scope["free-chapter"]);
  });
});
