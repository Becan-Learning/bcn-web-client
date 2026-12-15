import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { viewAll, viewFree, viewSingle } from "@/lib/plans/plan-fixtures.test-helper";
import { PlanCard } from "./plan-card";

const mocks = vi.hoisted(() => ({ account: vi.fn() }));
vi.mock("@/lib/auth/client", () => ({ useAccount: () => mocks.account() }));
vi.mock("@/i18n/navigation", () => ({ Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/becan/kit", () => ({ PrimaryButton: ({ href, children }: { href: string; children: ReactNode }) => <a href={href} data-primary>{children}</a> }));

const render = (props: Partial<Parameters<typeof PlanCard>[0]>, locale: "ar" | "en" = "ar") =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <PlanCard plan={viewFree} {...props} />
    </NextIntlClientProvider>,
  );
const textOf = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.account.mockReturnValue({ account: null, isPending: true });
});

describe("PlanCard free action", () => {
  it("renders the visitor button for viewer=client, identical to the plain visitor card", () => {
    expect(render({ viewer: "client" })).toBe(render({ viewer: "guest" }));
    expect(render({ viewer: "client" })).toContain(`<a href="/join">${ar.PlanCard.startFree}</a>`);
  });

  it("swaps to the student button after hydration once an account exists", () => {
    mocks.account.mockReturnValue({ account: { id: "u1" }, isPending: false });
    const html = render({ viewer: "client" });
    expect(html).toContain(`<a href="/home">${ar.PlanCard.goHome}</a>`);
    expect(html).not.toContain("/join");
  });

  it("renders the same markup after the swap as a card rendered for a student on the server", () => {
    mocks.account.mockReturnValue({ account: { id: "u1" }, isPending: false });
    expect(render({ viewer: "client" })).toBe(render({ viewer: "student" }));
  });

  it("owns both free destinations: /join for a guest and /home for a student", () => {
    expect(render({ viewer: "guest" })).toContain('href="/join"');
    expect(render({ viewer: "student" })).toContain(`<a href="/home">${ar.PlanCard.goHome}</a>`);
    expect(render({ viewer: "student" })).not.toContain("/join");
  });
});

describe("PlanCard paid action", () => {
  it("sends a student to the payment page with the Plan and the remembered Course", () => {
    expect(render({ plan: viewSingle, viewer: "student", courseId: "cs101" })).toContain('href="/checkout?plan=single-course&amp;course=cs101"');
    expect(render({ plan: viewSingle, viewer: "student" })).toContain('href="/checkout?plan=single-course"');
  });

  it("sends a guest to sign up first, then to the same payment page", () => {
    const html = render({ plan: viewAll, viewer: "guest", courseId: "cs101" });
    expect(html).toContain(`href="/join?next=${encodeURIComponent("/checkout?plan=all-courses&course=cs101")}"`);
    expect(html).not.toContain('href="/checkout');
  });

  it("draws the guest's link for viewer=client and swaps to the payment page for a signed-in student", () => {
    const guest = render({ plan: viewSingle, viewer: "client" });
    expect(guest).toBe(render({ plan: viewSingle, viewer: "guest" }));
    mocks.account.mockReturnValue({ account: { id: "u1" }, isPending: false });
    expect(render({ plan: viewSingle, viewer: "client" })).toBe(render({ plan: viewSingle, viewer: "student" }));
  });

  it("keeps the featured card the only primary button", () => {
    expect(render({ plan: viewAll })).toContain("data-primary");
    expect(render({ plan: viewSingle })).not.toContain("data-primary");
    expect(render({ plan: viewFree })).not.toContain("data-primary");
  });

  it("marks the current plan and leaves it without a link", () => {
    const html = render({ plan: viewSingle, current: true });
    expect(html).not.toContain("<a");
    expect(textOf(html)).toContain(ar.PlanCard.current);
  });
});

describe.each(["ar", "en"] as const)("PlanCard content in %s", (locale) => {
  const messages = (locale === "ar" ? ar : en).PlanCard;

  it("shows a paid price with the struck-through price beside it, the finals line and VAT", () => {
    for (const [plan, price, compare] of [[viewSingle, "79", "149"], [viewAll, "99", "299"]] as const) {
      const html = render({ plan }, locale);
      const text = textOf(html);
      expect(text).toContain(price);
      expect(html).toMatch(new RegExp(`<del[^>]*>.*${compare}.*</del>`));
      expect(text).toContain(messages.untilFinals);
      expect(text).toContain(messages.vatIncluded);
    }
  });

  it("shows the price the backend sent: a changed price and struck-through price change the card", () => {
    const text = textOf(render({ plan: { ...viewSingle, price: 129, comparePrice: 199 } }, locale));
    expect(text).toContain("129");
    expect(textOf(render({ plan: { ...viewSingle, price: 129, comparePrice: 199 } }, locale))).toContain("199");
    expect(text).not.toMatch(/\b79\b|\b149\b/);
  });

  it("shows no struck-through price when the backend sends none", () => {
    expect(render({ plan: { ...viewSingle, comparePrice: null } }, locale)).not.toContain("<del");
  });

  it("shows the Free cap as monthly use in Arabic and per 30 days in English, and no finals line or VAT note", () => {
    const text = textOf(render({ plan: viewFree }, locale));
    expect(text).toContain(locale === "ar" ? "10 أسئلة شهريًا" : "10 live answers every 30 days");
    expect(text).toContain(messages.scope["free-chapter"].main);
    expect(text).not.toContain(messages.untilFinals);
    expect(text).not.toContain(messages.vatIncluded);
    expect(text).not.toMatch(/month/i);
  });

  it("never shows a paid Plan's Live answer cap", () => {
    for (const plan of [viewSingle, viewAll]) {
      const text = textOf(render({ plan }, locale));
      expect(text).not.toMatch(/\b(100|150)\b/);
      expect(text).not.toMatch(/أسئلة|سؤال|live answer/i);
    }
    expect(textOf(render({ plan: { ...viewSingle, liveAnswerCap: null } }, locale))).not.toMatch(/أسئلة|سؤال|live answer/i);
  });

  it("titles All courses in full and the others with the name the backend sends", () => {
    expect(textOf(render({ plan: viewAll }, locale))).toContain(messages.scope["all-courses"].title);
    expect(textOf(render({ plan: viewSingle }, locale))).toContain(viewSingle.name[locale]);
    expect(textOf(render({ plan: viewFree }, locale))).toContain(viewFree.name[locale]);
  });

  it("says what each Plan opens from its scope", () => {
    expect(textOf(render({ plan: viewSingle }, locale))).toContain(messages.scope["one-course"].main);
    expect(textOf(render({ plan: viewAll }, locale))).toContain(messages.scope["all-courses"].main);
  });
});

it("says in full what the All courses card is, in both languages", () => {
  expect(ar.PlanCard.scope["all-courses"].title).toBe("كل المواد المتاحة + أي مادة نضيفها");
  expect(en.PlanCard.scope["all-courses"].title).toBe("Every available course, plus any we add");
});
