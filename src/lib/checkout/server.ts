import "server-only";

import { headers } from "next/headers";
import { studentHeaders } from "@/lib/auth/forwarded-headers";
import { readBackend } from "@/lib/backend/read-backend";
import { quoteSchema } from "./schema";

/** What the student would pay for this Plan (and Course): the backend decides what may be bought, at what price. */
export async function getQuote(planId: string, courseId: string | null) {
  /* Read the request outside the network-error catch so the dynamic-rendering signals stay intact. */
  const forwarded = studentHeaders(await headers());
  const query = new URLSearchParams({ plan: planId });
  if (courseId) query.set("course", courseId);
  return readBackend(`/me/checkout/quote?${query}`, quoteSchema, { headers: forwarded, cache: "no-store" });
}
