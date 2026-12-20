import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import { viewAll, viewFree, viewSingle } from "@/lib/plans/plan-fixtures.test-helper";
import type { PlanView } from "@/lib/plans/view";
import PlansPage from "./page";

const mocks = vi.hoisted(() => ({ plans: vi.fn(), viewer: vi.fn(), quote: vi.fn(), locale: "ar" as "ar" | "en" }));
vi.mock("@/lib/plans/server", () => ({ getPlans: mocks.plans, getViewer: mocks.viewer }));
vi.mock("@/lib/checkout/server", () => ({ getQuote: mocks.quote }));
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
  PlanCard: ({ plan, courseId, code, viewer, current, held, upgrade }: { plan: PlanView; courseId: string | null; code: string | null; viewer: string; current: boolean; held: string | null; upgrade: { priceHalalas: number } | null }) => (
    <article data-plan={plan.id} data-course={courseId ?? ""} data-code={code ?? ""} data-viewer={viewer} data-current={String(current)} data-held={held ?? ""} data-upgrade={upgrade ? String(upgrade.priceHalalas) : ""} />
  ),
}));
vi.mock("@/components/becan/retry-button", () => ({ RetryButton: ({ label }: { label: string }) => <button>{label}</button> }));

const props = (locale: "ar" | "en", search: Record<string, string | string[]> = {}) => ({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(search) });
const textOf = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.plans.mockResolvedValue({ ok: true, plans: [viewFree, viewSingle, viewAll] });
  mocks.viewer.mockResolvedValue({ signedIn: false, planId: null, scope: null });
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

  it("hands every card the discount code of the link, lowercased and cleaned, and nothing when it could not be one", async () => {
    const withCode = renderToStaticMarkup(await PlansPage(props("ar", { code: "SARA10" })));
    expect(withCode.match(/data-code="sara10"/g)).toHaveLength(3);
    expect(renderToStaticMarkup(await PlansPage(props("ar", { code: "ab" })))).not.toContain('data-code="a');
    expect(renderToStaticMarkup(await PlansPage(props("ar", { code: "Sara-10" })))).toContain('data-code="sara10"');
    expect(renderToStaticMarkup(await PlansPage(props("ar")))).toContain('data-code=""');
  });

  it("draws the cards for the reader and marks the student's current Plan", async () => {
    mocks.viewer.mockResolvedValue({ signedIn: true, planId: "single-course", scope: "one-course" });
    mocks.quote.mockResolvedValue({ ok: false, kind: "network" });
    const html = renderToStaticMarkup(await PlansPage(props("ar")));
    expect(html).toContain('data-plan="single-course" data-course="" data-code="" data-viewer="student" data-current="true"');
    expect(html).toContain('data-plan="free" data-course="" data-code="" data-viewer="student" data-current="false"');
    expect(renderToStaticMarkup(await PlansPage(props("ar")))).toContain('data-viewer="student"');
  });

  describe("the Upgrade", () => {
    const upgradeQuote = { ok: true, data: { kind: "upgrade", plan: { id: "all-courses" }, course: null, from: { plan: { id: "single-course" }, course: { id: "cs101" } }, priceHalalas: 7000, comparePriceHalalas: null, totalHalalas: 7000, currency: "SAR", publishableKey: "pk_test_x" } };
    const refused = (status: number, code: string) => ({ ok: false, kind: "http", status, code });

    it("asks the backend for the All courses quote with no Course for a Single course student, and hands every card what they hold and the quoted price", async () => {
      mocks.viewer.mockResolvedValue({ signedIn: true, planId: "single-course", scope: "one-course" });
      mocks.quote.mockResolvedValue(upgradeQuote);
      const html = renderToStaticMarkup(await PlansPage(props("ar", { course: "cs101" })));
      expect(mocks.quote).toHaveBeenCalledExactlyOnceWith("all-courses", null);
      expect(html.match(/data-held="one-course"/g)).toHaveLength(3);
      expect(html.match(/data-upgrade="7000"/g)).toHaveLength(3);
    });

    it("uses what the student pays (the total), never a difference worked out here from the two Plan prices", async () => {
      mocks.viewer.mockResolvedValue({ signedIn: true, planId: "single-course", scope: "one-course" });
      mocks.quote.mockResolvedValue({ ok: true, data: { ...upgradeQuote.data, priceHalalas: 4950, totalHalalas: 4950 } });
      expect(renderToStaticMarkup(await PlansPage(props("en")))).toContain('data-upgrade="4950"');
    });

    it.each([["a refusal", refused(409, "NOTHING_TO_BUY")], ["an outage", { ok: false, kind: "network" }], ["a purchase quote", { ok: true, data: { ...upgradeQuote.data, kind: "purchase" } }]])("gives no price, and still draws the page, on %s", async (_name, quote) => {
      mocks.viewer.mockResolvedValue({ signedIn: true, planId: "single-course", scope: "one-course" });
      mocks.quote.mockResolvedValue(quote);
      const html = renderToStaticMarkup(await PlansPage(props("ar")));
      expect(html.match(/data-plan=/g)).toHaveLength(3);
      expect(html).not.toMatch(/data-upgrade="\d/);
    });

    it("reads no quote for anyone else: a visitor, a Free student, an All courses student, or when All courses is not on sale", async () => {
      for (const viewer of [{ signedIn: false, planId: null, scope: null }, { signedIn: true, planId: "free", scope: "free-chapter" }, { signedIn: true, planId: "all-courses", scope: "all-courses" }]) {
        mocks.viewer.mockResolvedValue(viewer);
        await PlansPage(props("ar"));
      }
      mocks.viewer.mockResolvedValue({ signedIn: true, planId: "single-course", scope: "one-course" });
      mocks.plans.mockResolvedValue({ ok: true, plans: [viewFree, viewSingle] });
      await PlansPage(props("ar"));
      expect(mocks.quote).not.toHaveBeenCalled();
    });

    it("tells the cards of an All courses student what they hold, so both paid cards say they have everything", async () => {
      mocks.viewer.mockResolvedValue({ signedIn: true, planId: "all-courses", scope: "all-courses" });
      const html = renderToStaticMarkup(await PlansPage(props("ar")));
      expect(html.match(/data-held="all-courses"/g)).toHaveLength(3);
    });

    it("knows a Single course student whose Plan is no longer on sale from their allowance, not from the list", async () => {
      mocks.viewer.mockResolvedValue({ signedIn: true, planId: "single-course", scope: "one-course" });
      mocks.plans.mockResolvedValue({ ok: true, plans: [viewFree, viewAll] });
      mocks.quote.mockResolvedValue(upgradeQuote);
      expect(renderToStaticMarkup(await PlansPage(props("ar")))).toContain('data-upgrade="7000"');
    });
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
