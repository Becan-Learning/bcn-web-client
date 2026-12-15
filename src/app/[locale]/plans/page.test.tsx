import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import { viewAll, viewFree, viewSingle } from "@/lib/plans/plan-fixtures.test-helper";
import type { PlanView } from "@/lib/plans/view";
import PlansPage from "./page";

const mocks = vi.hoisted(() => ({ plans: vi.fn(), viewer: vi.fn(), locale: "ar" as "ar" | "en" }));
vi.mock("@/lib/plans/server", () => ({ getPlans: mocks.plans, getViewer: mocks.viewer }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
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
  QuietLink: ({ href, children }: { href: string; children: ReactNode }) => <a data-quiet={href}>{children}</a>,
}));
vi.mock("@/components/becan/plan-card", () => ({
  PlanCard: ({ plan, courseId, viewer, current }: { plan: PlanView; courseId: string | null; viewer: string; current: boolean }) => (
    <article data-plan={plan.id} data-course={courseId ?? ""} data-viewer={viewer} data-current={String(current)} />
  ),
}));
vi.mock("@/components/becan/retry-button", () => ({ RetryButton: ({ label }: { label: string }) => <button>{label}</button> }));

const props = (locale: "ar" | "en", search: Record<string, string | string[]> = {}) => ({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(search) });
const textOf = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.plans.mockResolvedValue({ ok: true, plans: [viewFree, viewSingle, viewAll] });
  mocks.viewer.mockResolvedValue({ signedIn: false, planId: null });
});

describe("plans page", () => {
  it.each(["ar", "en"] as const)("shows one card per listed Plan with no comparison table in %s", async (locale) => {
    const html = renderToStaticMarkup(await PlansPage(props(locale)));
    expect(html.match(/data-plan=/g)).toHaveLength(3);
    expect(html).not.toContain("<table");
    const messages = (locale === "ar" ? ar : en).Plans;
    expect(textOf(html)).toContain(messages.howToPay);
    expect(textOf(html)).toContain(messages.validUntil);
    expect(textOf(html)).not.toContain(messages.noPaidPlans);
  });

  it("hands the remembered Course to every card, and nothing when there is none", async () => {
    const withCourse = renderToStaticMarkup(await PlansPage(props("ar", { course: "cs101" })));
    expect(withCourse.match(/data-course="cs101"/g)).toHaveLength(3);
    const without = renderToStaticMarkup(await PlansPage(props("ar")));
    expect(without.match(/data-course=""/g)).toHaveLength(3);
    expect(renderToStaticMarkup(await PlansPage(props("ar", { course: ["a", "b"] })))).toContain('data-course="a"');
  });

  it("draws the cards for the reader and marks the student's current Plan", async () => {
    mocks.viewer.mockResolvedValue({ signedIn: true, planId: "single-course" });
    const html = renderToStaticMarkup(await PlansPage(props("ar")));
    expect(html).toContain('data-plan="single-course" data-course="" data-viewer="student" data-current="true"');
    expect(html).toContain('data-plan="free" data-course="" data-viewer="student" data-current="false"');
    expect(renderToStaticMarkup(await PlansPage(props("ar")))).toContain('data-viewer="student"');
  });

  it.each(["ar", "en"] as const)("shows the Free card and the next-term line when no paid Plan is listed in %s", async (locale) => {
    mocks.plans.mockResolvedValue({ ok: true, plans: [viewFree] });
    const html = renderToStaticMarkup(await PlansPage(props(locale)));
    const messages = (locale === "ar" ? ar : en).Plans;
    expect(html.match(/data-plan=/g)).toHaveLength(1);
    expect(textOf(html)).toContain(messages.noPaidPlans);
    expect(textOf(html)).not.toContain(messages.howToPay);
    expect(textOf(html)).not.toContain(messages.validUntil);
  });

  it("shows an error with a retry when the plans cannot be read", async () => {
    mocks.plans.mockResolvedValue({ ok: false });
    const html = renderToStaticMarkup(await PlansPage(props("en")));
    expect(textOf(html)).toContain(en.Plans.errorTitle);
    expect(textOf(html)).toContain(en.Plans.retry);
  });
});
