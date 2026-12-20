"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { isCheckoutPath } from "@/lib/checkout/checkout-policy";

/* The payment pages' Content Security Policy arrives with the *document*, so it protects only a page the browser loaded as a whole. Moving between two pages of the site without a reload
   (the router's soft navigation) keeps the first document's policy and its scripts. This keeps the payment pages honest in both directions:

   - **Coming in.** A payment page reached by a soft navigation (the plans page's button, the return from sign-up) was not loaded under the policy and the analytics script may already be running
     in it, so the page reloads itself before the card form exists (`useCheckoutDocument`).
   - **Going out.** A page left by a soft navigation would keep the strict policy, which would block what the Session and the catalog need (the room, the content CDN). So a click on a link that leaves the
     payment pages loads the next page as a whole (`LeaveAsDocument`). The link works as it always did for a new tab, a download or a modifier key. */

/** The URL the browser loaded this document from (not the current one): undefined where the browser keeps no record (tests). */
function loadedPath(): string | undefined {
  const [entry] = performance.getEntriesByType("navigation");
  return entry ? new URL(entry.name).pathname : undefined;
}

/** Whether this document was loaded as a payment page (or the browser cannot say). */
const loadedAsCheckout = () => {
  const path = loadedPath();
  return path === undefined || isCheckoutPath(path);
};
const neverChanges = () => () => {};

/** `"ready"` for a document that was loaded as a payment page. Otherwise the page is reloaded, and the answer stays `"checking"` (also on the server, so nothing that takes a card is built before the browser has answered). */
export function useCheckoutDocument(): "checking" | "ready" {
  const ready = useSyncExternalStore(neverChanges, loadedAsCheckout, () => false);
  useEffect(() => {
    /* Asked again here, not read from `ready`: the first render of a hydrating page still holds the server's answer. */
    if (!loadedAsCheckout()) window.location.reload();
  }, []);
  return ready ? "ready" : "checking";
}

/** The click that leaves the payment pages goes to the browser as a whole-page navigation. */
function leave(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute("download")) return;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin || isCheckoutPath(url.pathname)) return;
  event.preventDefault();
  event.stopPropagation();
  window.location.assign(url.href);
}

/** Wraps the payment pages (their layout). */
export function CheckoutDocument({ children }: { children: ReactNode }) {
  useEffect(() => {
    /* The capture phase on the document runs before React's own handler, which would start the soft navigation. */
    document.addEventListener("click", leave, true);
    return () => document.removeEventListener("click", leave, true);
  }, []);
  return children;
}
