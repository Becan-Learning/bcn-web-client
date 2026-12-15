/* Site pages a visitor opens without signing in that make a good destination in search results. The path has no locale prefix; `/` is the landing page.
   `sitemap-paths.test.ts` guards it: every path has a real page, and every static page in `scripts/check-static.mjs`
   is either here or in `EXCLUDED_STATIC` with a written reason. */
export const SITEMAP_PATHS = [
  "/",
  "/contact",
  "/cookies",
  "/courses",
  "/faq",
  "/plans",
  "/privacy",
  "/refunds",
  "/request",
  "/terms",
] as const;

/* Static but not destinations: they do not enter the sitemap. */
export const EXCLUDED_STATIC = {
  "/maintenance": "A maintenance screen shown when needed, not a page anyone goes to",
  "/status": "Service status is real-time, so it is not indexed",
  "/request/sent": "The screen after the form is submitted",
} as const;

/* What a crawler is blocked from in `robots.ts`: what requires sign-in or concerns payment. No locale prefix; matching is by prefix, so `/settings` with no trailing
   slash covers the main settings page, and `/checkout` covers `/checkout/result`. Here and not in `robots.ts` so the guard stops any of them entering the sitemap. */
export const PRIVATE_PREFIXES = ["/home", "/session/", "/settings", "/checkout"] as const;
