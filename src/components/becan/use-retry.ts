"use client";

import { startTransition } from "react";
import { useRouter } from "@/i18n/navigation";

/* Retry in the two error screens (`[locale]/error.tsx` and `global-error-content.tsx`).

   `reset` alone clears the boundary state in the browser and re-renders the tree that already arrived (which still contains
   the same error thrown from the server), so the error comes straight back with no request. Hence `router.refresh()` requests a fresh tree,
   and `reset` runs with it in the same transition so the screen is only replaced once the new tree arrives. It needs the locale provider
   above it (`useRouter` from `@/i18n/navigation` reads the locale).

   `reset` may not arrive: in `next dev` the dev overlay renders `global-error` with the `error` prop alone
   (`app-dev-overlay-error-boundary.js`), so it is only called if it is a function. */
export function useRetry(reset: (() => void) | undefined) {
  const router = useRouter();
  return () => startTransition(() => {
    router.refresh();
    if (typeof reset === "function") reset();
  });
}
