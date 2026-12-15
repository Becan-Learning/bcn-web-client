"use client";

import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth/client";

type SocialRequest = Parameters<typeof authClient.signIn.social>[0];
type SocialError = { code?: string; status?: number };

/* The library redirects the browser to Google once the request succeeds; we keep the button disabled until then,
   and re-enable it if the student comes back with the back button from the page's bfcache. */
export function useGoogleRedirect() {
  const [redirecting, setRedirecting] = useState(false);
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setRedirecting(false);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  /* Returns the error if the request fails before the redirect, and `null` if the redirect started. */
  const start = async (request: SocialRequest): Promise<SocialError | null> => {
    setRedirecting(true);
    try {
      const { error } = await authClient.signIn.social(request);
      if (error) setRedirecting(false);
      return error ?? null;
    } catch {
      setRedirecting(false);
      return {};
    }
  };

  return { redirecting, start };
}
