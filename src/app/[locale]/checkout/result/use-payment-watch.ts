"use client";

import { useCallback, useEffect, useState } from "react";
import { confirmPayment } from "@/lib/checkout/client";
import type { CheckoutPayment } from "@/lib/checkout/schema";

/* Asking the backend what became of a Payment, again and again while it is unfinished.

   The backend's confirm is the only thing that says (the URL's own `id`, `status` and `message` are never read). It answers `pending` while Moyasar has not finished, which is not a failure and never a reason to pay again:
   the page asks again by itself, quickly at first (a 3-D Secure return is usually settled within seconds) and then every ten seconds, and stops after ten minutes with a button to ask once more. A call that could not be
   made (no connection, the backend down) is not a verdict either: it is shown as "we can't reach our system" and tried again. */

export const FAST_POLL_MS = 3_000;
export const SLOW_POLL_MS = 10_000;
/** After this long of asking, the page stops by itself and offers a button. */
export const FAST_WINDOW_MS = 60_000;
export const GIVE_UP_MS = 10 * 60_000;

export type Watched =
  /** Nothing known yet */
  | { kind: "checking"; unreachable: boolean }
  | { kind: "payment"; payment: CheckoutPayment }
  | { kind: "not-found" }
  | { kind: "signed-out" };

const SETTLED = new Set(["paid", "failed", "needs_review", "refunded"]);

export function usePaymentWatch(paymentId: string | null): { watched: Watched; stopped: boolean; checkNow: () => void } {
  const [watched, setWatched] = useState<Watched>(paymentId ? { kind: "checking", unreachable: false } : { kind: "not-found" });
  const [stopped, setStopped] = useState(false);
  const [round, setRound] = useState(0);
  const checkNow = useCallback(() => {
    setStopped(false);
    setRound((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!paymentId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();

    const ask = async () => {
      const outcome = await confirmPayment(paymentId);
      if (cancelled) return;
      if (outcome.kind === "not-found" || outcome.kind === "signed-out") {
        setWatched({ kind: outcome.kind });
        return;
      }
      if (outcome.kind === "payment") {
        setWatched({ kind: "payment", payment: outcome.payment });
        if (SETTLED.has(outcome.payment.state)) return;
      } else {
        /* Keep what is known: a pending Payment stays "pending" through one dropped call. */
        setWatched((current) => (current.kind === "payment" ? current : { kind: "checking", unreachable: true }));
      }
      const elapsed = Date.now() - startedAt;
      if (elapsed >= GIVE_UP_MS) {
        setStopped(true);
        return;
      }
      timer = setTimeout(() => void ask(), elapsed < FAST_WINDOW_MS ? FAST_POLL_MS : SLOW_POLL_MS);
    };
    void ask();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [paymentId, round]);

  return { watched, stopped, checkNow };
}
