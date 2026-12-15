"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useAccount } from "@/lib/auth/client";
import { safeNext } from "@/lib/auth/next-path";
import { buildVerifyCallbackURL } from "@/lib/auth/verify-callback";

const NEXT_KEY = "becan:next";
const subscribe = (notify: () => void) => {
  window.addEventListener("storage", notify);
  window.addEventListener(NEXT_KEY, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(NEXT_KEY, notify);
  };
};

export function useAuthReturn(next: string, remember = true) {
  const locale = useLocale();
  const storedDestination = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return safeNext(next || sessionStorage.getItem(NEXT_KEY));
      } catch {
        return safeNext(next);
      }
    },
    () => safeNext(next),
  );
  const [consumedReturn, setConsumedReturn] = useState<{
    next: string;
    destination: string;
  } | null>(null);
  const destination = consumedReturn?.next === next
    ? consumedReturn.destination
    : storedDestination;

  /* Only the destination is saved, so the Chapter choice survives the email-link round trip. */
  useEffect(() => {
    if (!next || !remember) return;
    try {
      sessionStorage.setItem(NEXT_KEY, safeNext(next));
      window.dispatchEvent(new Event(NEXT_KEY));
    } catch {
      /* Blocked storage does not block sign-up. */
    }
  }, [next, remember]);

  const clearReturn = useCallback(() => {
    /* Deleting the stored copy does not change the destination of links already open on this screen. */
    setConsumedReturn({ next, destination });
    try {
      sessionStorage.removeItem(NEXT_KEY);
    } catch {
      /* Blocked storage does not block sign-in. */
    }
  }, [next, destination]);

  return {
    destination,
    callbackURL: locale === "en" ? `/en${destination}` : destination,
    verifyCallbackURL: buildVerifyCallbackURL(locale, destination),
    clearReturn,
  };
}

export function useSignedInRedirect(
  destination: string,
  clearReturn: () => void,
) {
  const { account, isPending } = useAccount();
  const router = useRouter();
  useEffect(() => {
    if (!isPending && account) {
      clearReturn();
      router.replace(destination);
    }
  }, [account, isPending, destination, clearReturn, router]);
}
