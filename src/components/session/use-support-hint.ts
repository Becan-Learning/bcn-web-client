import { useEffect, useState } from "react";

/* The "الدعم من هنا" (Support is here) bubble appears once when the screen is drawn and then disappears on its own: a one-time notice, not a state that follows the session. It is rendered on the server
   and in hydration as in the browser, and the count starts at mount. */
export const SUPPORT_HINT_MS = 3_000;

export function useSupportHint() {
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), SUPPORT_HINT_MS);
    return () => clearTimeout(timer);
  }, []);

  return !expired;
}
