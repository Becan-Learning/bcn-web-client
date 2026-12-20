/* Discount codes on the payment page (ADR 0022, web ticket 157). A code is lowercase English letters and digits, 3 to 32 (the backend's `^[a-z0-9]{3,32}$`), typed in a field or carried in a link.
   The browser never works out a discount: it only sends the code and shows what the backend's quote says. */

/* The names are the page URLs' and the backend's alike (`/plans?code=`, `/checkout?code=`, the quote's query and the start's body), so a code travels under one name everywhere. */
export const COUPON_CODE_PARAM = "code";
export const WITHOUT_COUPON_PARAM = "withoutCoupon";

export const COUPON_CODE_MIN = 3;
export const COUPON_CODE_MAX = 32;

/** What a code field and a link may hold. Everything else (spaces, dashes, Arabic letters, accents) is dropped, not sent. ASCII is filtered before lowercasing so a look-alike such as the Kelvin sign never turns into a "k". */
export function cleanCode(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
}

/** The field's value while typing: cleaned and cut at the longest a code can be. */
export const typedCode = (raw: string): string => cleanCode(raw).slice(0, COUPON_CODE_MAX);

/** Whether a code is worth sending: the form the backend accepts. */
export const isSendableCode = (code: string): boolean => code.length >= COUPON_CODE_MIN && code.length <= COUPON_CODE_MAX;

/** A code from a URL (`?code=SARA10`): cleaned the same way, and null unless it could be a code. A code too short or too long is dropped, never trimmed into a different one. */
export function codeFromParam(raw: string | string[] | undefined): string | null {
  const value = cleanCode((Array.isArray(raw) ? raw[0] : raw) ?? "");
  return isSendableCode(value) ? value : null;
}

/** What the quote and the start are asked about a Coupon. They always agree: the start sends what the quote was made with.
    - `code`: apply that code, or refuse it.
    - `withoutCoupon`: apply none, not even the Account's own.
    - neither: the backend applies the Account's best email-tied Coupon for the Plan, if there is one. */
export type CouponRequest = { code?: string; withoutCoupon?: true };

/** Why a code was not applied, each with words in `Checkout.coupon.reasons.*`. */
export const COUPON_REASONS = ["notFound", "notStarted", "ended", "notForPlan", "alreadyUsed", "usedUp", "notForAccount", "invalid", "busy", "unavailable"] as const;
export type CouponReason = (typeof COUPON_REASONS)[number];

const REASON_OF_CODE: Record<string, CouponReason> = {
  COUPON_NOT_FOUND: "notFound",
  COUPON_NOT_STARTED: "notStarted",
  COUPON_ENDED: "ended",
  COUPON_NOT_FOR_PLAN: "notForPlan",
  COUPON_ALREADY_USED: "alreadyUsed",
  COUPON_USED_UP: "usedUp",
  COUPON_NOT_FOR_ACCOUNT: "notForAccount",
};

/** What a refusal of a quote or a start that carried a `code` means for the code.
    - `null`: the refusal is not about the code (a Plan that is gone, an outage): the page deals with it as it always did.
    - `"upgrade"`: the code was sent on an Upgrade, which takes none; the page asks again without it and says nothing.
    - a reason: the code was not applied, and the student is told why. */
export function couponRefusal(status: number, code: string | undefined): CouponReason | "upgrade" | null {
  if (code === "COUPON_NOT_FOR_UPGRADE") return "upgrade";
  if (code && code in REASON_OF_CODE) return REASON_OF_CODE[code];
  if (status === 429 || code === "RATE_LIMITED") return "busy";
  if (status === 400 && code === "INVALID_REQUEST") return "invalid";
  return null;
}

/** The query pairs of a request (the quote's query string; the start's body has the same names). */
export function couponParams(coupon: CouponRequest): [string, string][] {
  if (coupon.code) return [[COUPON_CODE_PARAM, coupon.code]];
  if (coupon.withoutCoupon) return [[WITHOUT_COUPON_PARAM, "true"]];
  return [];
}
