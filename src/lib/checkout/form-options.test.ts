// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { CARD_NETWORKS, formOptions, paymentMethods, initiatePayment, resultPath, type InitiatingReport } from "./form-options";
import { APPLE_PAY_VERSION } from "./apple-pay";
import type { CheckoutQuote } from "./schema";
import type { StartOutcome } from "./client";

const ID = "6f1c2b0e-3a4d-4c55-9a8e-0b1c2d3e4f50";
export const quote: CheckoutQuote = {
  kind: "purchase",
  from: null,
  plan: { id: "lite", name: { ar: "باقة", en: "Lite" }, scope: "one-course" },
  course: { id: "cs101", code: "CS101", name: { ar: "مادة", en: "Intro" } },
  priceHalalas: 7900,
  comparePriceHalalas: 14900,
  discountHalalas: 0,
  coupon: null,
  totalHalalas: 7900,
  currency: "SAR",
  publishableKey: "pk_test_abc123",
};
const started = (over: Record<string, unknown> = {}): StartOutcome => ({ kind: "started", payment: { paymentId: ID, intentId: "intent-1", clientSecret: "secret-1", totalHalalas: 7900, currency: "SAR", ...over } as never });

afterEach(() => document.body.replaceChildren());

describe("formOptions", () => {
  it("is exactly the set the proof used: the quote's amount and key, cards only, no bank coupon, an intent, and no on_completed", () => {
    const element = document.createElement("div");
    const on = vi.fn();
    const options = formOptions({ element, quote, language: "ar", origin: "https://becan.example", onInitiating: on, applePay: false });
    expect(options).toEqual({
      element,
      amount: 7900,
      currency: "SAR",
      description: "Becan: Lite (CS101)",
      publishable_api_key: "pk_test_abc123",
      callback_url: "https://becan.example/checkout/result",
      methods: ["creditcard"],
      supported_networks: ["mada", "visa", "mastercard"],
      language: "ar",
      apply_coupon: false,
      use_payment_intent: true,
      on_initiating: on,
    });
    expect(options).not.toHaveProperty("on_completed");
    expect(options).not.toHaveProperty("apple_pay");
    expect(paymentMethods(false)).toEqual(["creditcard"]);
    expect(CARD_NETWORKS).toEqual(["mada", "visa", "mastercard"]);
  });

  it("with Apple Pay offered: Apple Pay first, then cards, and the Apple Pay block for Becan's Saudi account", () => {
    const options = formOptions({ element: document.createElement("div"), quote, language: "en", origin: "https://becan.example", onInitiating: vi.fn(), applePay: true });
    expect(options.methods).toEqual(["applepay", "creditcard"]);
    expect(options.apple_pay).toEqual({ country: "SA", label: "Becan", validate_merchant_url: "https://api.moyasar.com/v1/applepay/initiate", version: 6 });
    expect(options.apple_pay?.version).toBe(APPLE_PAY_VERSION);
    expect(options.supported_networks).toEqual(["mada", "visa", "mastercard"]);
    expect(options.use_payment_intent).toBe(true);
    expect(options).not.toHaveProperty("on_completed");
  });

  it("describes an Upgrade as one, with no Course", () => {
    const upgrade = { ...quote, kind: "upgrade" as const, plan: { id: "all-courses", name: { ar: "كل المواد", en: "All courses" }, scope: "all-courses" }, course: null };
    expect(formOptions({ element: document.createElement("div"), quote: upgrade, language: "en", origin: "https://x.example", onInitiating: vi.fn(), applePay: false }).description).toBe("Becan: Upgrade to All courses");
  });

  it("carries no personal data in the description", () => {
    const options = formOptions({ element: document.createElement("div"), quote: { ...quote, course: null }, language: "en", origin: "https://x.example", onInitiating: vi.fn(), applePay: false });
    expect(options.description).toBe("Becan: Lite");
  });

  /* The form's own validation throws on a bad option and draws "Form configuration issue!" in its place: loading the real bundle here catches a wrong network name or a missing option. */
  it.each([["ar", false], ["en", false], ["ar", true], ["en", true]] as const)("passes the form's own validation in %s (Apple Pay: %s)", async (language, applePay) => {
    const element = document.createElement("div");
    document.body.append(element);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { default: Moyasar } = await import("moyasar-payment-form");
    Moyasar.init(formOptions({ element, quote, language, origin: "http://localhost:3001", onInitiating: async () => false, applePay }));
    await vi.waitFor(() => expect(element.querySelector("input, button")).not.toBeNull());
    expect(element.textContent).not.toContain("Form configuration issue");
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("initiatePayment", () => {
  const run = async (outcome: StartOutcome) => {
    const reports: InitiatingReport[] = [];
    const start = vi.fn(async () => outcome);
    const result = await initiatePayment({ quote, language: "en", origin: "https://becan.example", report: (report) => reports.push(report), start });
    return { result, reports, start };
  };

  it("starts a Payment for the quote's Plan and Course and hands the form its intent and the result page's address", async () => {
    const { result, reports, start } = await run(started());
    expect(start).toHaveBeenCalledWith({ plan: "lite", course: "cs101", language: "en" });
    expect(result).toEqual({ payment_intent: { id: "intent-1", client_secret: "secret-1" }, callback_url: `https://becan.example/checkout/result?payment=${ID}` });
    expect(reports).toEqual([{ kind: "started", paymentId: ID }]);
  });

  it("starts with the code, or withoutCoupon, the quote was made with, and with neither when the backend chose the Coupon", async () => {
    for (const [coupon, sent] of [[{ code: "sara10" }, { code: "sara10" }], [{ withoutCoupon: true as const }, { withoutCoupon: true }], [{}, {}], [undefined, {}]] as const) {
      const start = vi.fn(async () => started());
      await initiatePayment({ quote, language: "en", origin: "https://x.example", report: () => {}, coupon, start });
      expect(start).toHaveBeenCalledWith({ plan: "lite", course: "cs101", language: "en", ...sent });
    }
  });

  it("still refuses to go on when a discounted start's total is not the quote's", async () => {
    const reports: InitiatingReport[] = [];
    const discounted = { ...quote, discountHalalas: 800, coupon: { code: "sara10", percentOff: 10, amountOffHalalas: null, auto: false }, totalHalalas: 7100 };
    const result = await initiatePayment({ quote: discounted, language: "en", origin: "https://x.example", report: (r) => reports.push(r), coupon: { code: "sara10" }, start: async () => started({ totalHalalas: 7900 }) });
    expect(result).toBe(false);
    expect(reports).toEqual([{ kind: "price-changed" }]);
  });

  it("sends a null Course for a Plan with none", async () => {
    const start = vi.fn(async () => started());
    await initiatePayment({ quote: { ...quote, course: null }, language: "ar", origin: "https://x.example", report: () => {}, start });
    expect(start).toHaveBeenCalledWith({ plan: "lite", course: null, language: "ar" });
  });

  it("starts an Upgrade with the quote's Plan and no Course, which is how the backend knows it is one", async () => {
    const upgrade = { ...quote, kind: "upgrade" as const, plan: { id: "all-courses", name: { ar: "كل المواد", en: "All courses" }, scope: "all-courses" }, course: null, totalHalalas: 7000 };
    const start = vi.fn(async () => started({ totalHalalas: 7000 }));
    const result = await initiatePayment({ quote: upgrade, language: "en", origin: "https://x.example", report: () => {}, start });
    expect(start).toHaveBeenCalledWith({ plan: "all-courses", course: null, language: "en" });
    expect(result).not.toBe(false);
  });

  it.each(["covered", "unavailable", "signed-out", "busy", "gateway", "network", "failed"] as const)("stops the form and reports a refusal: %s", async (reason) => {
    const { result, reports } = await run({ kind: "refused", reason });
    expect(result).toBe(false);
    expect(reports).toEqual([{ kind: "refused", reason }]);
  });

  it("stops the form when the Payment's total is not the one the student read", async () => {
    const { result, reports } = await run(started({ totalHalalas: 9900 }));
    expect(result).toBe(false);
    expect(reports).toEqual([{ kind: "price-changed" }]);
  });
});

describe("resultPath", () => {
  it("is the result page with the Payment id", () => expect(resultPath(ID)).toBe(`/checkout/result?payment=${ID}`));
});
