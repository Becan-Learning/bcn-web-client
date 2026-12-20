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

  it("carries the link's discount code to the payment page, through sign-up for a guest, and never on an Upgrade", () => {
    expect(render({ plan: viewSingle, viewer: "student", courseId: "cs101", code: "sara10" })).toContain('href="/checkout?plan=single-course&amp;course=cs101&amp;code=sara10"');
    expect(render({ plan: viewAll, viewer: "guest", code: "sara10" })).toContain(`href="/join?next=${encodeURIComponent("/checkout?plan=all-courses&code=sara10")}"`);
    const upgrade = render({ plan: viewAll, viewer: "student", held: "one-course", code: "sara10" });
    expect(upgrade).toContain('href="/checkout?plan=all-courses"');
    expect(upgrade).not.toContain("sara10");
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

describe.each(["ar", "en"] as const)("PlanCard for a student who holds a Plan, in %s", (locale) => {
  const messages = (locale === "ar" ? ar : en).PlanCard;

  describe("on Single course", () => {
    const held = { held: "one-course", viewer: "student", current: false } as const;

    it("turns the All courses card into an Upgrade: the quoted difference, the carry-over line and one button to the payment page with no Course", () => {
      const html = render({ plan: viewAll, ...held, upgrade: { priceHalalas: 7000 }, courseId: "cs101" }, locale);
      const text = textOf(html);
      expect(text).toContain(messages.upgrade.label);
      expect(text).toContain("70");
      expect(text).not.toMatch(/\b99\b|\b299\b/);
      expect(html).not.toContain("<del");
      expect(text).toContain(messages.upgrade.carryOver);
      expect(text).not.toContain(messages.scope["all-courses"].detail);
      expect(text).toContain(messages.untilFinals);
      expect(text).toContain(messages.vatIncluded);
      expect(html).toContain(`<a href="/checkout?plan=all-courses" data-primary="true">${messages.upgrade.action}</a>`);
      expect(html).not.toContain("cs101");
    });

    it("takes the difference from the quote alone: another quote, another number", () => {
      expect(textOf(render({ plan: viewAll, ...held, upgrade: { priceHalalas: 4950 } }, locale))).toContain("49.50");
    });

    it("says the price is on the payment page, and still leads there, when no quote could be read", () => {
      const html = render({ plan: viewAll, ...held, upgrade: null }, locale);
      expect(textOf(html)).toContain(messages.upgrade.priceOnPaymentPage);
      expect(textOf(html)).not.toMatch(/\b99\b|\b299\b/);
      expect(html).toContain('href="/checkout?plan=all-courses"');
    });

    it("keeps the Single course card as their Plan, with no button, and leaves Free alone", () => {
      const single = render({ plan: viewSingle, held: "one-course", viewer: "student", current: true }, locale);
      expect(textOf(single)).toContain(messages.current);
      expect(single).not.toContain("<a");
      expect(single).not.toContain(messages.upgrade.label);
      expect(render({ plan: viewFree, ...held }, locale)).toContain('href="/home"');
    });
  });

  describe("on All courses", () => {
    const held = { held: "all-courses", viewer: "student" } as const;

    it("tells the Single course card they already have everything and offers nothing to buy", () => {
      const html = render({ plan: viewSingle, ...held, current: false }, locale);
      const text = textOf(html);
      expect(text).toContain(messages.covered.main);
      expect(text).toContain(messages.covered.detail);
      expect(html).not.toContain("<a");
      expect(text).not.toMatch(/\b79\b|\b149\b/);
      expect(text).not.toContain(messages.untilFinals);
    });

    it("says it on their own All courses card too, which keeps its current-plan label and no button", () => {
      const html = render({ plan: viewAll, ...held, current: true }, locale);
      const text = textOf(html);
      expect(text).toContain(messages.covered.main);
      expect(text).toContain(messages.current);
      expect(html).not.toContain("<a");
      expect(text).not.toMatch(/\b99\b|\b299\b/);
    });

    it("leaves the Free card as it is", () => {
      const html = render({ plan: viewFree, ...held, current: false }, locale);
      expect(html).toContain('href="/home"');
      expect(textOf(html)).not.toContain(messages.covered.main);
    });
  });

  it("changes nothing for a visitor, for a Free student or where the page does not know the student's Plan", () => {
    for (const plan of [viewSingle, viewAll]) {
      const unknown = render({ plan }, locale);
      expect(render({ plan, held: null, viewer: "student" }, locale)).toBe(render({ plan, viewer: "student" }, locale));
      expect(render({ plan, held: "free-chapter", viewer: "student" }, locale)).toBe(render({ plan, viewer: "student" }, locale));
      expect(unknown).not.toContain(messages.upgrade.label);
      expect(unknown).not.toContain(messages.covered.main);
    }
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
