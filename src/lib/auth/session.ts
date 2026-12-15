import "server-only";

import { headers } from "next/headers";
import type { Locale } from "next-intl";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { AccountSession } from "./types";
import { safeNext } from "./next-path";
import { backendUrl } from "./backend";
import { BackendUnavailableError } from "./backend-outage";
import { hasSessionCookie } from "./session-cookie";
import { studentHeaders } from "./forwarded-headers";

const accountSessionSchema = z.object({
  user: z.object({
    id: z.string().min(1),
    name: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
    image: z.string().nullable().optional(),
    createdAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
    phoneNumber: z.string(),
    phoneNumberVerified: z.boolean(),
    institutionId: z.string(),
    majorId: z.string(),
    /* The two-step verification add-on field in the user type; the server may omit it for an ordinary account. */
    twoFactorEnabled: z.boolean().nullable().default(null),
  }),
  session: z.object({
    id: z.string().min(1),
    userId: z.string().min(1),
    token: z.string(),
    expiresAt: z.coerce.date(),
    createdAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
    ipAddress: z.string().nullable().optional(),
    userAgent: z.string().nullable().optional(),
  }),
});

/* The explicit answer "no session" is `200` with a `null` body (or `401`). Anything else (no connection · 5xx · an invalid response)
   is not "signed out": `BackendUnavailableError` is thrown so the error screen appears, and a signed-in student is not redirected to
   the sign-in page or shown the visitor view.

   The student's address crosses with the cookie, as in the `/me/*` reads: Better Auth limits `get-session` to 100 requests per ten seconds per address
   and path, and without an address every request from the web server falls into one shared bucket, so it answers 429 at roughly ten signed-in pages per second.
   Even so, a 429 stays an outage (the error screen, with a retry): a signed-in student who was briefly rate-limited and counted as "signed out"
   would be redirected to sign-in from protected pages, or see the visitor view on `/c/[code]` while signed in, and that is worse than a screen they can retry from. */
export async function getAccountFromHeaders(incoming: Pick<Headers, "get">): Promise<AccountSession | null> {
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}/api/auth/get-session`, {
      headers: studentHeaders(incoming),
      cache: "no-store",
    });
  } catch {
    console.error("Account session request failed");
    throw new BackendUnavailableError({ kind: "network" });
  }
  if (response.status === 401) return null;
  if (response.status !== 200) {
    console.error("Account session request failed", { status: response.status });
    throw new BackendUnavailableError({ kind: "http", status: response.status });
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    console.error("Invalid Account session response");
    throw new BackendUnavailableError({ kind: "invalid", status: response.status });
  }
  if (data === null) return null;
  const parsed = accountSessionSchema.safeParse(data);
  if (!parsed.success) {
    console.error("Invalid Account session response");
    throw new BackendUnavailableError({ kind: "invalid", status: response.status });
  }
  return parsed.data;
}

/* Does the request carry a session cookie? Asked before the student's reads start early (see `hasSessionCookie`). */
export async function requestHasSessionCookie(): Promise<boolean> {
  return hasSessionCookie((await headers()).get("cookie"));
}

/* With no cookie there is no trip to the server at all: a visitor is a visitor. With a cookie, it throws when the server is down. */
export async function getAccount(): Promise<AccountSession | null> {
  /* Read the request outside the network-error catch so we do not swallow the dynamic-rendering signals. */
  const incoming = await headers();
  if (!hasSessionCookie(incoming.get("cookie"))) return null;
  return getAccountFromHeaders(incoming);
}

export async function requireAccount(locale: Locale, path: string): Promise<AccountSession> {
  const accountSession = await getAccount();
  if (!accountSession) {
    return redirect({ locale, href: { pathname: "/sign-in", query: { next: safeNext(path) } } });
  }
  return accountSession;
}
