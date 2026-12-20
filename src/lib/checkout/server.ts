import "server-only";

import { headers } from "next/headers";
import { studentHeaders } from "@/lib/auth/forwarded-headers";
import { readBackend } from "@/lib/backend/read-backend";
import { couponParams, type CouponRequest } from "./coupon";
import { quoteSchema } from "./schema";

/** What the student would pay for this Plan (and Course): the backend decides what may be bought, at what price, and what a code takes off (or why it does not). */
export async function getQuote(planId: string, courseId: string | null, coupon: CouponRequest = {}) {
  /* Read the request outside the network-error catch so the dynamic-rendering signals stay intact. */
  const forwarded = studentHeaders(await headers());
  const query = new URLSearchParams({ plan: planId });
  if (courseId) query.set("course", courseId);
  for (const [name, value] of couponParams(coupon)) query.set(name, value);
  return readBackend(`/me/checkout/quote?${query}`, quoteSchema, { headers: forwarded, cache: "no-store" });
}
