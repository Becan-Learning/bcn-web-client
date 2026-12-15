import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import { viewAll, viewFree, viewSingle } from "@/lib/plans/plan-fixtures.test-helper";
import type { PlanView } from "@/lib/plans/view";
import { Pricing } from "./sections";

const mocks = vi.hoisted(() => ({ plans: vi.fn() }));
/* No `getViewer` here on purpose: reading it (request headers) makes the landing page dynamic. */
vi.mock("@/lib/plans/server", () => ({ getPlans: mocks.plans }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "ar", messages: ar, namespace } as never),
}));
vi.mock("@/components/becan/plan-card", () => ({ PlanCard: ({ plan, viewer }: { plan: PlanView; viewer?: string }) => <article data-plan={plan.id} data-viewer={viewer} /> }));
vi.mock("@/components/becan/kit", () => ({
  Section: ({ children, id }: { children: ReactNode; id?: string }) => <section id={id}>{children}</section>,
  PrimaryButton: () => null,
  QuietLink: ({ href, children }: { href: string; children: ReactNode }) => <a data-quiet={href}>{children}</a>,
}));
vi.mock("@/i18n/navigation", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));

const listed = [viewFree, viewSingle, viewAll];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("landing Pricing section", () => {
  it("renders one card per listed Plan under #pricing, with the finals note and no billing cycle", async () => {
    mocks.plans.mockResolvedValue({ ok: true, plans: listed });
    const html = renderToStaticMarkup(await Pricing());
    expect(html).toContain('id="pricing"');
    expect(html.match(/data-plan=/g)).toHaveLength(3);
    expect(html).toContain(ar.Landing.Sections.pricingNote);
    expect(ar.Landing.Sections.pricingNote).toContain("تحويل بنكي");
    expect(ar.Landing.Sections.pricingNote).toContain("واتساب");
    expect(en.Landing.Sections.pricingNote).toContain("bank transfer");
    expect(html).not.toContain(ar.Landing.Sections.pricingNoPaid);
  });

  it("renders every card for the client-decided viewer, leaving destinations and the signed-in swap to the card", async () => {
    mocks.plans.mockResolvedValue({ ok: true, plans: listed });
    const html = renderToStaticMarkup(await Pricing());
    for (const id of ["free", "single-course", "all-courses"]) expect(html).toContain(`data-plan="${id}" data-viewer="client"`);
  });

  it("adds one compare link to /plans under the grid", async () => {
    mocks.plans.mockResolvedValue({ ok: true, plans: listed });
    const html = renderToStaticMarkup(await Pricing());
    expect(html.match(/data-quiet="\/plans"/g)).toHaveLength(1);
    expect(html).toContain(ar.Landing.Sections.comparePlans);
  });

  it("shows the Free card and a line that the next term's offer opens soon when no paid Plan is listed", async () => {
    mocks.plans.mockResolvedValue({ ok: true, plans: [viewFree] });
    const html = renderToStaticMarkup(await Pricing());
    expect(html.match(/data-plan=/g)).toHaveLength(1);
    expect(html).toContain(ar.Landing.Sections.pricingNoPaid);
    expect(html).not.toContain(ar.Landing.Sections.pricingNote);
    expect(ar.Landing.Sections.pricingNoPaid).toContain("قريبًا");
    expect(en.Landing.Sections.pricingNoPaid).toContain("soon");
  });

  it("renders nothing when the plans cannot be read, so the landing never breaks", async () => {
    mocks.plans.mockResolvedValue({ ok: false });
    expect(await Pricing()).toBeNull();
  });
});
