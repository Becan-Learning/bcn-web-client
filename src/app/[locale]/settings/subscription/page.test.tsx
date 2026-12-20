import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createFormatter, createTranslator } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../../messages/ar.json";
import en from "../../../../../messages/en.json";
import type { Allowance } from "@/lib/allowance/schema";
import type { BackendResult } from "@/lib/backend/read-backend";
import SubscriptionPage, { generateMetadata } from "./page";
import { RetryButton } from "@/components/becan/retry-button";

const backend = vi.hoisted(() => ({ allowance: vi.fn(), course: vi.fn(), account: vi.fn(), refresh: vi.fn(), locale: "ar" as "ar" | "en" }));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh: backend.refresh }),
  Link: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a>,
}));
vi.mock("@/lib/courses/server", () => ({ getCourse: backend.course }));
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

const free: Allowance = {
  unlimited: false,
  plan: { id: "free", name: { ar: "الباقة المجانية", en: "Free plan" }, scope: "free-chapter", courseId: null, termEndsOn: null },
  period: { start: "2026-10-01T00:00:00Z", end: "2026-10-31T00:00:00Z" },
  liveAnswers: { cap: 10, used: 3, granted: 0, left: 7, countShown: true, warnAt: 3, resetsAt: "2026-10-31T00:00:00Z" },
};
const paidCount = { cap: 100, used: 40, granted: 0, left: 60, countShown: false, warnAt: 10, resetsAt: null };
const single: Allowance = {
  ...free,
  plan: { id: "single-course", name: { ar: "مادة واحدة", en: "Single course" }, scope: "one-course", courseId: "math-101", termEndsOn: "2027-01-20" },
  liveAnswers: paidCount,
};
const all: Allowance = {
  ...free,
  plan: { id: "all-courses", name: { ar: "كل المواد", en: "All courses" }, scope: "all-courses", courseId: null, termEndsOn: "2027-01-20" },
  liveAnswers: { ...paidCount, cap: 150, left: 90 },
};
const course = { id: "math-101", name: { ar: "الرياضيات", en: "Mathematics" } };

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
  });

describe("Plan page", () => {
  it.each(["ar", "en"] as const)("shows a Free student the count of the Period, when it comes back and one button to the plans page in %s", async (locale) => {
    const messages = (locale === "ar" ? ar : en).Settings.Subscription;
    const html = await render(locale, { ok: true, data: free });
    const text = textOf(html);
    expect(text).toContain(free.plan.name[locale]);
    expect(text).toContain(locale === "ar" ? "باقي لك 7 من 10 أسئلة" : "7 of 10 Live answers left");
    expect(text).toContain(locale === "ar" ? "ترجع لك أسئلتك في 31 أكتوبر 2026" : "Your Live answers come back on October 31, 2026");
    expect(text).toContain(messages.plans);
    expect(html.match(/href="\/plans"/g)).toHaveLength(1);
    expect(backend.course).not.toHaveBeenCalled();
    expect(html).toMatch(/class="[^"]*text-4xl leading-none[^"]*tracking-tight/);
    expect(html).not.toContain("<h2");
    expect(html).not.toContain("<dl");
    expect(text).not.toMatch(/[٠-٩]/);
    expect(backend.account).toHaveBeenCalledWith(locale, "/settings/subscription");
    expect(backend.allowance).toHaveBeenCalledOnce();
    expect((await generateMetadata(props(locale))).title).toBe(messages.metadataTitle);
  });

  it("counts the Extra Live answers staff gave in the cap, and shows no count for an unlimited account", async () => {
    const granted = { ...free, liveAnswers: { ...free.liveAnswers, cap: 15, granted: 5, left: 12 } };
    expect(textOf(await render("en", { ok: true, data: granted }))).toContain("12 of 15 Live answers left");
    const unlimited = { ...free, unlimited: true, liveAnswers: { ...free.liveAnswers, cap: null, left: null, resetsAt: null } };
    expect(textOf(await render("en", { ok: true, data: unlimited }))).not.toMatch(/Live answers left/);
  });

  it.each(["ar", "en"] as const)("shows a Single course student the Course and the Term end, with no count, cap or button in %s", async (locale) => {
    backend.course.mockResolvedValue({ ok: true, data: course });
    const html = await render(locale, { ok: true, data: single });
    const text = textOf(html);
    expect(text).toContain(single.plan.name[locale]);
    expect(text).toContain(course.name[locale]);
    expect(text).toContain(locale === "ar" ? "صالحة حتى نهاية الفاينل: 20 يناير 2027" : "Valid until the end of finals: January 20, 2027");
    expect(backend.course).toHaveBeenCalledExactlyOnceWith("math-101");
    expect(text).not.toMatch(/[0-9٠-٩]+ (of|من)|Live answers left|100/);
    expect(text).not.toMatch(/[٠-٩]/);
  });

  it.each(["ar", "en"] as const)("links a Single course student to the Upgrade: one button to the payment page for All courses, with no price worked out here, in %s", async (locale) => {
    backend.course.mockResolvedValue({ ok: true, data: course });
    const messages = (locale === "ar" ? ar : en).Settings.Subscription;
    const html = await render(locale, { ok: true, data: single });
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="/checkout?plan=all-courses"');
    expect(textOf(html)).toContain(messages.upgrade);
    expect(textOf(html)).toContain(messages.upgradeHint);
    expect(textOf(html)).not.toMatch(/\b\d+ (ريال|SAR)|SAR \d+/);
  });

  it("offers no Upgrade to a Free or an All courses student", async () => {
    expect(await render("en", { ok: true, data: free })).not.toContain("/checkout");
    expect(await render("en", { ok: true, data: all })).not.toContain("/checkout");
    expect(textOf(await render("en", { ok: true, data: all }))).not.toContain(en.Settings.Subscription.upgrade);
  });

  it("leaves the Course line out when the catalog cannot be read, and the Plan page still renders", async () => {
    backend.course.mockResolvedValue({ ok: false, kind: "network" });
    const text = textOf(await render("en", { ok: true, data: single }));
    expect(text).toContain("Single course");
    expect(text).toContain("Valid until the end of finals: January 20, 2027");
    expect(text).not.toContain("Course:");
  });

  it.each(["ar", "en"] as const)("shows an All courses student the Term end only, with no Course, count or button in %s", async (locale) => {
    const html = await render(locale, { ok: true, data: all });
    const text = textOf(html);
    expect(text).toContain(all.plan.name[locale]);
    expect(text).toContain(locale === "ar" ? "صالحة حتى نهاية الفاينل: 20 يناير 2027" : "Valid until the end of finals: January 20, 2027");
    expect(backend.course).not.toHaveBeenCalled();
    expect(html).not.toContain("<a");
    expect(text).not.toMatch(/150|90|Live answers|أسئلة/);
  });

  it.each(["ar", "en"] as const)("has no minutes, Sessions, Courses rows, renewal date, payment method or cancel control in %s", async (locale) => {
    const messages = (locale === "ar" ? ar : en).Settings.Subscription;
    expect(Object.keys(messages).sort()).toEqual(
      ["course", "errorBody", "errorTitle", "lede", "liveLeft", "metadataTitle", "plans", "resetsOn", "retry", "title", "upgrade", "upgradeHint", "validUntil"],
    );
    for (const data of [free, all]) {
      expect(textOf(await render(locale, { ok: true, data }))).not.toMatch(/دقيق|minute|حص[ةص]|session|تجديد|renew|إلغاء|cancel|payment|الدفع/i);
    }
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
      expect(textOf(html)).not.toContain(free.plan.name[locale]);
      expect(html).not.toContain("<dl");
    }
  });

  it("refreshes the page when retry is clicked", () => {
    const button = RetryButton({ label: en.Settings.Subscription.retry });
    button.props.onClick();
    expect(backend.refresh).toHaveBeenCalledOnce();
  });

  it("ignores a leftover query string", async () => {
    const result = { ok: true, data: free } as const;
    expect(await render("ar", result, { s: "stale" })).toBe(await render("ar", result));
  });

  it("reads and displays the current response each time", async () => {
    expect(textOf(await render("en", { ok: true, data: all }))).toContain("All courses");
    const text = textOf(await render("en", { ok: true, data: free }));
    expect(text).toContain("Free plan");
    expect(text).not.toContain("All courses");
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

  it("starts the Account and allowance reads together instead of one after another", async () => {
    const pending = { account: Promise.withResolvers<unknown>(), allowance: Promise.withResolvers<unknown>() };
    backend.account.mockReturnValue(pending.account.promise);
    backend.allowance.mockReturnValue(pending.allowance.promise);
    const page = SubscriptionPage(props("ar"));
    await vi.waitFor(() => {
      expect(backend.account).toHaveBeenCalledOnce();
      expect(backend.allowance).toHaveBeenCalledOnce();
    });
    pending.account.resolve({ user: { name: "Student" } });
    pending.allowance.resolve({ ok: true, data: free });
    expect(textOf(renderToStaticMarkup(await page))).toContain(free.plan.name.ar);
  });
});
