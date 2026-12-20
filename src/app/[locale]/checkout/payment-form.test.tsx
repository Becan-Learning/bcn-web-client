// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import type { StartOutcome } from "@/lib/checkout/client";
import type { MoyasarFormOptions } from "@/lib/checkout/form-options";
import type { CouponRequest } from "@/lib/checkout/coupon";
import type { CheckoutQuote } from "@/lib/checkout/schema";

const mocks = vi.hoisted(() => ({
  init: vi.fn(),
  start: vi.fn(),
  document: "ready" as "ready" | "checking",
  reload: vi.fn(),
  applePay: false,
}));
/* The form itself is replaced: this is the page around it. What the real form accepts is checked in `form-options.test.ts`. */
vi.mock("moyasar-payment-form", () => ({ default: { init: mocks.init } }));
vi.mock("@/lib/checkout/client", () => ({ startPayment: mocks.start }));
vi.mock("@/lib/checkout/apple-pay", async (original) => ({ ...(await original<typeof import("@/lib/checkout/apple-pay")>()), applePayOffered: () => mocks.applePay }));
vi.mock("./checkout-document", () => ({ useCheckoutDocument: () => mocks.document }));
vi.mock("@/lib/session/reload-page", () => ({ reloadPage: mocks.reload }));
vi.mock("@/i18n/navigation", () => ({ Link: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));
vi.mock("./moyasar-form.css", () => ({}));
import { PaymentForm } from "./payment-form";

const ID = "6f1c2b0e-3a4d-4c55-9a8e-0b1c2d3e4f50";
const quote: CheckoutQuote = {
  kind: "purchase",
  from: null,
  plan: { id: "lite", name: { ar: "باقة", en: "Lite" }, scope: "one-course" },
  course: { id: "cs101", code: "CS101", name: { ar: "مادة", en: "Intro" } },
  priceHalalas: 7900,
  comparePriceHalalas: null,
  discountHalalas: 0,
  coupon: null,
  totalHalalas: 7900,
  currency: "SAR",
  publishableKey: "pk_test_abc",
};
const t = (locale: "ar" | "en") => (locale === "ar" ? ar : en).Checkout;

function setup(locale: "ar" | "en" = "en", q: CheckoutQuote = quote, coupon?: CouponRequest) {
  const view = render(
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <PaymentForm quote={q} coupon={coupon} language={locale} />
    </NextIntlClientProvider>,
  );
  return view;
}
const options = () => mocks.init.mock.calls.at(-1)![0] as MoyasarFormOptions;
/** The student presses Pay: the form calls `on_initiating`. */
const press = async () => {
  let result: unknown;
  await act(async () => { result = await options().on_initiating({ type: "creditcard", bin: "41111111" }); });
  return result;
};
const started = (over: Record<string, unknown> = {}): StartOutcome => ({ kind: "started", payment: { paymentId: ID, intentId: "intent-1", clientSecret: "secret-1", totalHalalas: 7900, currency: "SAR", ...over } as never });

beforeEach(() => {
  mocks.document = "ready";
  mocks.applePay = false;
  mocks.init.mockReset();
  mocks.start.mockReset();
});
afterEach(cleanup);

describe("the form's mounting", () => {
  it("builds the form from the quote, in the page's language, into the card", async () => {
    setup("ar");
    await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(1));
    expect(options()).toMatchObject({ amount: 7900, currency: "SAR", publishable_api_key: "pk_test_abc", language: "ar", methods: ["creditcard"], apply_coupon: false, use_payment_intent: true });
    expect(options().element).toBe(screen.getByTestId("payment-form"));
  });

  it("shows the amount and the methods, the one-payment line and where the card goes", async () => {
    setup("en");
    await waitFor(() => expect(mocks.init).toHaveBeenCalled());
    expect(screen.getByText(t("en").payHint.replace("{amount}", "SAR 79"))).toBeTruthy();
    const networks = within(screen.getByRole("list", { name: t("en").networksLabel }));
    expect(networks.getAllByRole("listitem").map((chip) => chip.textContent)).toEqual(["mada", "Visa", "Mastercard"]);
    expect(screen.getByText(t("en").secureNote)).toBeTruthy();
  });

  it("numbers the card step only when it has a step before it (Single course)", async () => {
    const view = setup("en");
    expect(screen.getByRole("heading", { name: t("en").payTitle })).toBeTruthy();
    view.unmount();
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC"><PaymentForm quote={quote} language="en" step={2} /></NextIntlClientProvider>,
    );
    expect(screen.getByRole("heading", { name: new RegExp(`${t("en").step.replace("{n}", "2")}:\\s*${t("en").payTitle}`) })).toBeTruthy();
  });

  it("lays out the loading state inside the card, and replaces it once the form is built", async () => {
    setup("en");
    expect(screen.getByRole("status").textContent).toContain(t("en").formLoading);
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it.each(["ar", "en"] as const)("says an Upgrade opens every course on payment, and builds the form from its quote, in %s", async (locale) => {
    const upgrade: CheckoutQuote = { ...quote, kind: "upgrade", plan: { id: "all-courses", name: { ar: "كل المواد", en: "All courses" }, scope: "all-courses" }, course: null, priceHalalas: 7000, totalHalalas: 7000 };
    setup(locale, upgrade);
    await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(1));
    expect(options()).toMatchObject({ amount: 7000, description: "Becan: Upgrade to All courses" });
    const amount = locale === "ar" ? "70 ريال" : "SAR 70";
    expect(screen.getByText(t(locale).payHintUpgrade.replace("{amount}", amount))).toBeTruthy();
    expect(screen.queryByText(t(locale).payHint.replace("{amount}", amount))).toBeNull();
  });

  it("does not build the form until the document is known to be a payment page", () => {
    mocks.document = "checking";
    setup();
    expect(mocks.init).not.toHaveBeenCalled();
  });

  it("is built once: a re-render with the same quote does not rebuild it and clear the card", async () => {
    const view = setup();
    await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(1));
    view.rerender(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <PaymentForm quote={{ ...quote }} language="en" />
      </NextIntlClientProvider>,
    );
    expect(mocks.init).toHaveBeenCalledTimes(1);
  });

  it("says so, with a retry, when the form's code fails to load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.init.mockImplementationOnce(() => { throw new Error("boom"); });
    const user = userEvent.setup();
    setup("en");
    expect(await screen.findByText(t("en").formFailed)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: t("en").formRetry }));
    await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(t("en").formFailed)).toBeNull());
  });
});

describe("Apple Pay", () => {
  it.each(["ar", "en"] as const)("offered: the heading, the Apple Pay chip first and the line appear, and the form is built with Apple Pay, in %s", async (locale) => {
    mocks.applePay = true;
    setup(locale);
    await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(1));
    const text = (key: "payTitleApplePay" | "applePayLine") => t(locale)[key].replace(/<\/?ltr>/g, "");
    expect(text("payTitleApplePay")).toBe(locale === "ar" ? "ادفع بـ Apple Pay أو بالبطاقة" : "Pay with Apple Pay or a card");
    expect(screen.getByRole("heading", { name: text("payTitleApplePay") })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: t(locale).payTitle })).toBeNull();
    const chips = within(screen.getByRole("list", { name: t(locale).networksLabel })).getAllByRole("listitem");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Apple Pay", t(locale).networks.mada, "Visa", "Mastercard"]);
    expect(chips[0].getAttribute("dir")).toBe("ltr");
    expect(screen.getByText((_, node) => node?.tagName === "P" && node.textContent === text("applePayLine"))).toBeTruthy();
    expect(options().methods).toEqual(["applepay", "creditcard"]);
    expect(options().apple_pay).toMatchObject({ country: "SA", version: 6 });
  });

  it("not offered: today's page, with the card heading, three chips, no line and cards only", async () => {
    setup("en");
    await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("heading", { name: t("en").payTitle })).toBeTruthy();
    expect(within(screen.getByRole("list", { name: t("en").networksLabel })).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByText(/Apple Pay/)).toBeNull();
    expect(options().methods).toEqual(["creditcard"]);
    expect(options()).not.toHaveProperty("apple_pay");
  });

  it("builds the form once, after working out Apple Pay", async () => {
    mocks.applePay = true;
    setup("en");
    await waitFor(() => expect(mocks.init).toHaveBeenCalled());
    expect(mocks.init).toHaveBeenCalledTimes(1);
  });
});

describe("pressing Pay", () => {
  beforeEach(async () => {
    setup("en");
    await waitFor(() => expect(mocks.init).toHaveBeenCalled());
  });

  it("starts a Payment and gives the form its intent and the result page's address", async () => {
    mocks.start.mockResolvedValue(started());
    const result = await press();
    expect(mocks.start).toHaveBeenCalledWith({ plan: "lite", course: "cs101", language: "en" });
    expect(result).toEqual({ payment_intent: { id: "intent-1", client_secret: "secret-1" }, callback_url: `${window.location.origin}/checkout/result?payment=${ID}` });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["unavailable", "unavailable"],
    ["busy", "busy"],
    ["gateway", "gateway"],
    ["network", "network"],
    ["failed", "failed"],
  ] as const)("stops and says why when starting is refused: %s", async (reason, key) => {
    mocks.start.mockResolvedValue({ kind: "refused", reason });
    expect(await press()).toBe(false);
    expect((await screen.findByRole("alert")).textContent).toContain(t("en").start[key]);
  });

  it("keeps the form in place after a refusal that another try can fix", async () => {
    mocks.start.mockResolvedValue({ kind: "refused", reason: "network" });
    await press();
    expect(screen.getByTestId("payment-form").closest(".hidden")).toBeNull();
  });

  it("hides the form after a refusal that only a reload or a new page can fix", async () => {
    mocks.start.mockResolvedValue({ kind: "refused", reason: "unavailable" });
    await press();
    expect(screen.getByTestId("payment-form").closest(".hidden")).not.toBeNull();
  });

  it("clears the last problem when Pay is pressed again", async () => {
    mocks.start.mockResolvedValueOnce({ kind: "refused", reason: "network" }).mockResolvedValueOnce(started());
    await press();
    expect(screen.getByRole("alert")).toBeTruthy();
    await press();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tells a student who already has the plan, with no form and nothing to pay", async () => {
    mocks.start.mockResolvedValue({ kind: "refused", reason: "covered" });
    await press();
    expect(await screen.findByText(t("en").covered.title)).toBeTruthy();
    expect(screen.queryByTestId("payment-form")).toBeNull();
  });

  it("offers sign-in, back to this page, when the session ended", async () => {
    mocks.start.mockResolvedValue({ kind: "refused", reason: "signed-out" });
    await press();
    const link = await screen.findByRole("link", { name: t("en").start.signIn });
    expect(link.getAttribute("href")).toBe(`/sign-in?next=${encodeURIComponent("/checkout?plan=lite&course=cs101")}`);
  });

  it("refuses to go on when the Payment's total is not the one shown, and offers a reload", async () => {
    mocks.start.mockResolvedValue(started({ totalHalalas: 9900 }));
    const user = userEvent.setup();
    expect(await press()).toBe(false);
    expect((await screen.findByRole("alert")).textContent).toContain(t("en").start.priceChanged);
    await user.click(screen.getByRole("button", { name: t("en").start.reload }));
    expect(mocks.reload).toHaveBeenCalled();
  });
});

describe("a discount code", () => {
  const discounted: CheckoutQuote = { ...quote, discountHalalas: 800, totalHalalas: 7100, coupon: { code: "sara10", percentOff: 10, amountOffHalalas: null, auto: false } };

  it("builds the form from the discounted total and starts with the same code", async () => {
    setup("en", discounted, { code: "sara10" });
    await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(1));
    expect(options().amount).toBe(7100);
    mocks.start.mockResolvedValue(started({ totalHalalas: 7100 }));
    await press();
    expect(mocks.start).toHaveBeenCalledWith({ plan: "lite", course: "cs101", language: "en", code: "sara10" });
  });

  it("starts with withoutCoupon after Remove", async () => {
    setup("en", quote, { withoutCoupon: true });
    await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(1));
    mocks.start.mockResolvedValue(started());
    await press();
    expect(mocks.start).toHaveBeenCalledWith({ plan: "lite", course: "cs101", language: "en", withoutCoupon: true });
  });

  it("rebuilds the form when the Coupon changes and the total with it", async () => {
    const view = setup("en", quote, {});
    await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(1));
    view.rerender(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <PaymentForm quote={discounted} coupon={{ code: "sara10" }} language="en" />
      </NextIntlClientProvider>,
    );
    await waitFor(() => expect(mocks.init).toHaveBeenCalledTimes(2));
    expect(options().amount).toBe(7100);
  });

  it.each(["ar", "en"] as const)("says the code no longer holds, with nothing charged and a reload, and hides the form, in %s", async (locale) => {
    setup(locale, discounted, { code: "sara10" });
    await waitFor(() => expect(mocks.init).toHaveBeenCalled());
    mocks.start.mockResolvedValue({ kind: "refused", reason: "coupon" });
    expect(await press()).toBe(false);
    expect((await screen.findByRole("alert")).textContent).toContain(t(locale).start.coupon);
    expect(screen.getByTestId("payment-form").closest(".hidden")).not.toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: t(locale).start.reload }));
    expect(mocks.reload).toHaveBeenCalled();
  });

  it("returns to this page with the code after a sign-in", async () => {
    setup("en", discounted, { code: "sara10" });
    await waitFor(() => expect(mocks.init).toHaveBeenCalled());
    mocks.start.mockResolvedValue({ kind: "refused", reason: "signed-out" });
    await press();
    const link = await screen.findByRole("link", { name: t("en").start.signIn });
    expect(link.getAttribute("href")).toBe(`/sign-in?next=${encodeURIComponent("/checkout?plan=lite&course=cs101&code=sara10")}`);
  });
});

describe("in Arabic", () => {
  it("says the same things in Arabic", async () => {
    setup("ar");
    await waitFor(() => expect(mocks.init).toHaveBeenCalled());
    mocks.start.mockResolvedValue({ kind: "refused", reason: "gateway" });
    await press();
    expect((await screen.findByRole("alert")).textContent).toContain(ar.Checkout.start.gateway);
  });
});
