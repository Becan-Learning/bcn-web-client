import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../messages/ar.json";
import type { PlanView } from "@/lib/plans/view";
import { PlanCard } from "./plan-card";

const mocks = vi.hoisted(() => ({ account: vi.fn() }));
vi.mock("@/lib/auth/client", () => ({ useAccount: () => mocks.account() }));
vi.mock("@/i18n/navigation", () => ({ Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/becan/kit", () => ({ PrimaryButton: ({ href, children }: { href: string; children: ReactNode }) => <a href={href} data-primary>{children}</a> }));

const plan = (over: Partial<PlanView> = {}): PlanView => ({ id: "free", name: { ar: "مجانية", en: "Free" }, price: 0, minutes: 60, hours: 1, courses: 1, sessions: 6, badge: null, featured: false, ...over });

const render = (props: Partial<Parameters<typeof PlanCard>[0]>) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC">
      <PlanCard plan={plan()} href="/join" {...props} />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.account.mockReturnValue({ account: null, isPending: true });
});

describe("PlanCard free action", () => {
  it("renders the visitor button for freeAction=viewer, identical to the plain visitor card", () => {
    expect(render({ freeAction: "viewer" })).toBe(render({ freeAction: "start" }));
    expect(render({ freeAction: "viewer" })).toContain(`<a href="/join">${ar.PlanCard.startFree}</a>`);
  });

  it("swaps to the student button after hydration once an account exists", () => {
    mocks.account.mockReturnValue({ account: { id: "u1" }, isPending: false });
    const html = render({ freeAction: "viewer" });
    expect(html).toContain(`<a href="/home">${ar.PlanCard.goHome}</a>`);
    expect(html).not.toContain("/join");
  });

  it("matches what the server rendered for a student before this change", () => {
    mocks.account.mockReturnValue({ account: { id: "u1" }, isPending: false });
    expect(render({ freeAction: "viewer", href: "/join" })).toBe(render({ freeAction: "home", href: "/home" }));
  });

  it("keeps the featured free card a primary button in both versions", () => {
    expect(render({ plan: plan({ featured: true }), freeAction: "viewer" })).toContain('data-primary="true"');
    mocks.account.mockReturnValue({ account: { id: "u1" }, isPending: false });
    expect(render({ plan: plan({ featured: true }), freeAction: "viewer" })).toContain('<a href="/home" data-primary="true">');
  });

  it("does not swap paid plans", () => {
    mocks.account.mockReturnValue({ account: { id: "u1" }, isPending: false });
    const html = render({ plan: plan({ id: "lite", price: 90 }), href: "/checkout?plan=lite", freeAction: "viewer" });
    expect(html).toContain('href="/checkout?plan=lite"');
    expect(html).not.toContain('href="/home"');
  });
});
