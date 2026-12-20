import type { CheckoutQuote } from "./schema";
import type { CouponRequest } from "./coupon";
import { startPayment, type StartOutcome, type StartRefusal } from "./client";
import { APPLE_PAY_VERSION } from "./apple-pay";
import { MOYASAR_API } from "./checkout-policy";

/* The options of Moyasar's Payment Form (`moyasar-payment-form` 2.3.3, bundled), as proven with Moyasar's test environment (workspace issue 98). The package declares its options type in a global namespace
   it does not ship, so the part this page uses is typed here. */

/** What the student can pay with: cards always, and Apple Pay first where the browser has it built in (`apple-pay.ts`). STC Pay is not offered. Apple's script is allowed in `checkout-policy.ts`, and the options'
    `apple_pay` block is below. */
export const paymentMethods = (applePay: boolean) => (applePay ? (["applepay", "creditcard"] as const) : (["creditcard"] as const));

/** The card networks of Saudi Arabia that the form accepts; American Express is not offered. */
export const CARD_NETWORKS = ["mada", "visa", "mastercard"] as const;

/** The page's path for the result; `origin` is the page's own, so a student on a preview or a staging host returns to it. */
export const resultPath = (paymentId: string) => `/checkout/result?payment=${encodeURIComponent(paymentId)}`;

/** What `on_initiating` hands the form: the intent to fulfil and where to go after an in-page result. */
export type InitiatingResult = { payment_intent: { id: string; client_secret: string }; callback_url: string } | false;

export type MoyasarFormOptions = {
  element: HTMLElement;
  /** Halalas. Display only: Moyasar charges the intent's amount. */
  amount: number;
  currency: "SAR";
  /** Display only; the intent carries the description the backend set */
  description: string;
  publishable_api_key: string;
  /** Required by the form's own validation; every intent sets its own (below), and an in-page result goes to the one `on_initiating` returns */
  callback_url: string;
  methods: readonly string[];
  /** Only with Apple Pay: the form then loads Apple's script and checks the browser itself */
  apple_pay?: { country: string; label: string; validate_merchant_url: string; version: number };
  supported_networks: readonly string[];
  language: "ar" | "en";
  apply_coupon: false;
  use_payment_intent: true;
  on_initiating: (source: unknown) => Promise<InitiatingResult>;
};

/** What a started or refused attempt means for the page. */
export type InitiatingReport = { kind: "started"; paymentId: string } | { kind: "refused"; reason: StartRefusal } | { kind: "price-changed" };

/** The form's `on_initiating`: asks the backend to start a Payment when the student presses Pay.
    - Refused: nothing proceeds and the page says why (`report`).
    - The Payment's total differs from the quote the page showed (a price edited in between): nothing proceeds either, because the student would pay a number they did not see.
    - The start carries the same `code` (or `withoutCoupon`) the quote was made with; with neither, the backend picks the Account's own Coupon again, as it did for the quote.
    - The source the form hands over (the card's first digits) is never read or sent. */
export async function initiatePayment(options: {
  quote: CheckoutQuote;
  language: "ar" | "en";
  origin: string;
  report: (report: InitiatingReport) => void;
  /** What the quote was asked about a Coupon (`page.tsx`): the start sends the same, so it recomputes the quote the student read */
  coupon?: CouponRequest;
  start?: (input: { plan: string; course: string | null; language: "ar" | "en" } & CouponRequest) => Promise<StartOutcome>;
}): Promise<InitiatingResult> {
  const { quote, language, origin, report, coupon = {}, start = startPayment } = options;
  const outcome = await start({ plan: quote.plan.id, course: quote.course?.id ?? null, language, ...coupon });
  if (outcome.kind === "refused") {
    report({ kind: "refused", reason: outcome.reason });
    return false;
  }
  const { payment } = outcome;
  if (payment.totalHalalas !== quote.totalHalalas || payment.currency !== quote.currency) {
    report({ kind: "price-changed" });
    return false;
  }
  report({ kind: "started", paymentId: payment.paymentId });
  return {
    payment_intent: { id: payment.intentId, client_secret: payment.clientSecret },
    callback_url: `${origin}${resultPath(payment.paymentId)}`,
  };
}

/** The whole configuration. `callback_url` here is only what the form's validation needs. */
export function formOptions(options: {
  element: HTMLElement;
  quote: CheckoutQuote;
  language: "ar" | "en";
  origin: string;
  onInitiating: MoyasarFormOptions["on_initiating"];
  /** `applePayOffered()`: the form is built with the same answer the page's texts use */
  applePay: boolean;
}): MoyasarFormOptions {
  const { element, quote, language, origin, onInitiating, applePay } = options;
  return {
    element,
    amount: quote.totalHalalas,
    currency: quote.currency,
    description: `Becan: ${quote.kind === "upgrade" ? "Upgrade to " : ""}${quote.plan.name.en}${quote.course ? ` (${quote.course.code})` : ""}`,
    publishable_api_key: quote.publishableKey,
    callback_url: `${origin}/checkout/result`,
    methods: paymentMethods(applePay),
    ...(applePay ? { apple_pay: { country: "SA", label: "Becan", validate_merchant_url: `${MOYASAR_API}/v1/applepay/initiate`, version: APPLE_PAY_VERSION } } : {}),
    supported_networks: CARD_NETWORKS,
    language,
    apply_coupon: false,
    use_payment_intent: true,
    on_initiating: onInitiating,
  };
}
