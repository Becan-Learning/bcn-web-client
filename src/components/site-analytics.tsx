"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { usePathname } from "next/navigation";
import { isCheckoutPath } from "@/lib/checkout/checkout-policy";

/* The two Vercel scripts, left out of the payment pages: a card number is typed there, so no script but our own runs (ADR 0022).
   The path is the browser's own, with its language prefix (`isCheckoutPath` reads both). A page opened by clicking through from another one keeps the scripts it already loaded; `checkout/checkout-document.tsx` makes the payment pages load as a whole document. */
export function SiteAnalytics() {
  if (isCheckoutPath(usePathname())) return null;
  return (
    <>
      <Analytics />
      <SpeedInsights />
    </>
  );
}
