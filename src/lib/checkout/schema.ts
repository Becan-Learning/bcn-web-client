import { z } from "zod";

/* The three payment calls of the backend (backend `AGENTS.md`, "Paying"; workspace ADR 0022). The page never sends or reads an amount from anywhere but the quote. */

const localizedSchema = z.object({ ar: z.string().min(1), en: z.string().min(1) });

const quotedPlanSchema = z.object({ id: z.string().min(1), name: localizedSchema, scope: z.string().min(1) });
const quotedCourseSchema = z.object({ id: z.string().min(1), code: z.string().min(1), name: localizedSchema });

/** `GET /me/checkout/quote?plan=&course=`. `kind` is a purchase (from Free; `from` is null) or an Upgrade from a one-Course Plan (`plan` is All courses, `course` is null and `from` is what the student holds).
    An Upgrade's price is the difference the backend worked out, its `totalHalalas` equals `priceHalalas`, `coupon` is null, and no Coupon applies to it (`page.tsx` shows it with what the student holds). */
export const quoteSchema = z.object({
  kind: z.enum(["purchase", "upgrade"]),
  plan: quotedPlanSchema,
  course: quotedCourseSchema.nullable(),
  from: z.object({ plan: quotedPlanSchema, course: quotedCourseSchema.nullable() }).nullable(),
  /** The Plan's price before any discount (an Upgrade's difference) */
  priceHalalas: z.number().int().positive(),
  /** What the Coupon takes off, 0 without one */
  discountHalalas: z.number().int().min(0),
  /** The Coupon applied, if any: one of `percentOff` and `amountOffHalalas` is set. `auto` is true when the backend applied it by itself (the Account's own email-tied Coupon) and false when it is the code the student sent; a quote without it is read as false. */
  coupon: z
    .object({
      code: z.string().min(1),
      percentOff: z.number().int().positive().nullish(),
      amountOffHalalas: z.number().int().positive().nullish(),
      auto: z.boolean().default(false),
    })
    .nullable(),
  /** The struck-through price, null when there is none */
  comparePriceHalalas: z.number().int().positive().nullable(),
  /** What the student pays, in halalas, VAT included. The form shows exactly this. */
  totalHalalas: z.number().int().min(100),
  currency: z.literal("SAR"),
  /** The form's key (`pk_test_…` or `pk_live_…`); it can start no payment of ours on its own */
  publishableKey: z.string().regex(/^pk_(test|live)_\S+$/),
});
export type CheckoutQuote = z.infer<typeof quoteSchema>;

/** `POST /me/payments`: what the form needs to fulfil the intent, and the Payment's own id. */
export const startedPaymentSchema = z.object({
  paymentId: z.uuid(),
  intentId: z.string().min(1),
  clientSecret: z.string().min(1),
  totalHalalas: z.number().int().min(100),
  currency: z.literal("SAR"),
});
export type StartedPayment = z.infer<typeof startedPaymentSchema>;

/** The Payment's state as the result page shows it: `pending` (being confirmed: never pay again), `paid`, `failed` (a new attempt starts a new Payment), `needs_review` (paid, with nothing to open) or `refunded` (given back in full: it opens nothing, and nothing is asked of the student). */
export const PAYMENT_STATES = ["pending", "paid", "failed", "needs_review", "refunded"] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];

/** `POST /me/payments/:paymentId/confirm`. */
export const paymentSchema = z.object({
  id: z.uuid(),
  state: z.enum(PAYMENT_STATES),
  kind: z.enum(["purchase", "upgrade"]),
  planId: z.string().min(1),
  courseId: z.string().min(1).nullable(),
  /** An Upgrade's starting point; null for a purchase */
  fromPlanId: z.string().min(1).nullable(),
  fromCourseId: z.string().min(1).nullable(),
  totalHalalas: z.number().int().nonnegative(),
  /** Given back so far: part of the total while still paid, all of it once `refunded` */
  refundedHalalas: z.number().int().nonnegative(),
  currency: z.string().min(1),
  /** Moyasar's decline message, or one of our own codes (`intent_expired`, `intent_not_created`, `refunded`, `voided`). Untrusted text. */
  failureReason: z.string().nullable(),
  reviewReason: z.string().nullable(),
  createdAt: z.string(),
  paidAt: z.string().nullable(),
  refundedAt: z.string().nullable(),
});
export type CheckoutPayment = z.infer<typeof paymentSchema>;
