import { browserBackend } from "@/lib/backend/browser";
import type { CouponRequest } from "./coupon";
import { paymentSchema, startedPaymentSchema, type CheckoutPayment, type StartedPayment } from "./schema";

/* The browser's two payment calls (the quote is read on the server: `server.ts`). Neither sends an amount: the backend recomputes the quote when a Payment starts. */

/** Why the backend would not start a Payment. Each has its own words on the page (`Checkout.start.*`). */
export type StartRefusal =
  /** `ALREADY_COVERED` or `NOTHING_TO_BUY`: the student already has what the page sells */
  | "covered"
  /** The Plan is no longer on sale, or is not one a student can buy */
  | "unavailable"
  | "signed-out"
  /** The rate limit (429): too many starts in a minute */
  | "busy"
  /** Moyasar did not answer the backend (502 `PAYMENT_GATEWAY_FAILED`) */
  | "gateway"
  /** The discount code the quote applied (or the Account's own) no longer holds: used up, ended or stopped in between. Nothing was charged; reloading shows the price without it and why. */
  | "coupon"
  /** No answer at all: the connection, or the timeout */
  | "network"
  | "failed";

export type StartOutcome = { kind: "started"; payment: StartedPayment } | { kind: "refused"; reason: StartRefusal };

export async function startPayment(
  input: { plan: string; course: string | null; language: "ar" | "en" } & CouponRequest,
  fetchImpl?: typeof fetch,
): Promise<StartOutcome> {
  const result = await browserBackend(fetchImpl).request("/api/v1/me/payments", startedPaymentSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    cache: "no-store",
    timeout: "paymentStart",
  });
  if (result.ok) return { kind: "started", payment: result.data };
  if (result.kind === "network") return { kind: "refused", reason: "network" };
  if (result.status === 401) return { kind: "refused", reason: "signed-out" };
  /* The start checks the code again (`COUPON_USED_UP`, `COUPON_ENDED`, …): one answer here, since the page's reload shows which. */
  if (result.code?.startsWith("COUPON_")) return { kind: "refused", reason: "coupon" };
  if (result.status === 429) return { kind: "refused", reason: "busy" };
  if (result.status === 409 && (result.code === "ALREADY_COVERED" || result.code === "NOTHING_TO_BUY")) return { kind: "refused", reason: "covered" };
  if (result.code === "PLAN_NOT_AVAILABLE" || result.code === "PLAN_NOT_FOUND" || result.code === "PLAN_NOT_PAID") return { kind: "refused", reason: "unavailable" };
  if (result.code === "PAYMENT_GATEWAY_FAILED") return { kind: "refused", reason: "gateway" };
  return { kind: "refused", reason: "failed" };
}

/** What asking the backend about a Payment came to. `unreachable` is never "failed": the Payment may well be paid, so the page asks again. */
export type ConfirmOutcome =
  | { kind: "payment"; payment: CheckoutPayment }
  /** `PAYMENT_NOT_FOUND`: not this student's Payment, or no such Payment */
  | { kind: "not-found" }
  | { kind: "signed-out" }
  | { kind: "unreachable" };

/** The id is the only thing taken from the page's URL; Moyasar's own `id`, `status` and `message` there are never read. */
export async function confirmPayment(paymentId: string, fetchImpl?: typeof fetch): Promise<ConfirmOutcome> {
  const result = await browserBackend(fetchImpl).request(`/api/v1/me/payments/${encodeURIComponent(paymentId)}/confirm`, paymentSchema, {
    method: "POST",
    cache: "no-store",
    timeout: "paymentConfirm",
  });
  if (result.ok) return { kind: "payment", payment: result.data };
  if (result.status === 401) return { kind: "signed-out" };
  if (result.status === 404 || result.status === 400) return { kind: "not-found" };
  return { kind: "unreachable" };
}
