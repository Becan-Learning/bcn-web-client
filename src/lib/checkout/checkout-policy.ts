import { routing } from "@/i18n/routing";

/* The payment pages' own Content Security Policy, and which paths they are. A card number is typed into `/checkout`, so no script but our own may run there (ADR 0022, "Consequences").
   Framework-free: the proxy (Edge) and the browser both import it. */

const LOCALE_PREFIX = routing.locales.join("|");
const CHECKOUT_PATH = new RegExp(`^(?:/(?:${LOCALE_PREFIX}))?/checkout(?:/|$)`);

/** `/checkout` and everything under it (the result page), with or without a language prefix. */
export const isCheckoutPath = (pathname: string) => CHECKOUT_PATH.test(pathname);

/** The one third party the pages may talk to: the Payment Form fulfils the intent against it. */
export const MOYASAR_API = "https://api.moyasar.com";

/** Apple's script host: the Payment Form loads `apple-pay-sdk.js` from it when Apple Pay is offered (`apple-pay.ts`). */
export const APPLE_PAY_SCRIPT_HOST = "https://applepay.cdn-apple.com";

/** The policy for one response. `nonce` is fresh per request: Next puts it on its own inline scripts, and nothing else inline may run.
    - `script-src` names one host, Apple's (`apple-pay-sdk.js`): the form injects it only when Apple Pay is offered, and it is requested only then. The form itself is bundled with our build, and its AppSignal
      error reporter (it posts to `appsignal-endpoint.net`) stays blocked by `connect-src`.
    - No frames: Apple's script would open a window in an Apple `iframe` in browsers with no Apple Pay, which is why Apple Pay is offered only where it is built in (`docs/STATE.md`, "Paying").
    - `style-src` allows inline styles: the form and React set them, and a style cannot run a script.
    - `frame-ancestors 'none'`: nobody frames a payment page. */
export function checkoutPolicy(options: { nonce: string; dev?: boolean }): string {
  const { nonce, dev = false } = options;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${APPLE_PAY_SCRIPT_HOST}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    /* The development server talks to the browser over a web socket on the same host. */
    `connect-src 'self' ${MOYASAR_API}${dev ? " ws:" : ""}`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
