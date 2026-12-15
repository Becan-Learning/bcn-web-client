import type { Locale } from "next-intl";
import { oauthErrorKey, type AuthErrorKey } from "./errors";
import { safeNext } from "./next-path";
import { toE164Saudi } from "./phone";

/* What is handed to Better Auth redirects outside next-intl, so the locale prefix is added by hand here. */
const prefixed = (locale: Locale, path: string) =>
  locale === "en" ? `/en${path}` : path;

function signInErrorURL(locale: Locale, destination: string) {
  return prefixed(locale, `/sign-in?${new URLSearchParams({ next: destination })}`);
}

function joinErrorURL(locale: Locale, destination: string) {
  return prefixed(
    locale,
    `/join?${new URLSearchParams({ method: "google", next: destination })}`,
  );
}

/* Sign-in: without `requestSignUp`, so a Google email with no account returns with `signup_disabled`. */
export function googleSignInRequest(locale: Locale, next: string) {
  const destination = safeNext(next);
  return {
    provider: "google" as const,
    callbackURL: prefixed(locale, destination),
    errorCallbackURL: signInErrorURL(locale, destination),
  };
}

export type GoogleSignUpFields = {
  phoneNumber: string;
  institutionId: string;
  majorId: string;
};

/* Sign-up: the server validates the three fields with the same rules as email sign-up. */
export function googleSignUpRequest(
  locale: Locale,
  next: string,
  fields: GoogleSignUpFields,
) {
  const phoneNumber = toE164Saudi(fields.phoneNumber);
  if (!phoneNumber) throw new Error("Invalid Saudi mobile number");
  const destination = safeNext(next);
  const callbackURL = prefixed(locale, destination);
  return {
    provider: "google" as const,
    requestSignUp: true,
    additionalData: {
      phoneNumber,
      institutionId: fields.institutionId,
      majorId: fields.majorId,
    },
    callbackURL,
    newUserCallbackURL: callbackURL,
    errorCallbackURL: joinErrorURL(locale, destination),
  };
}

/* Re-authentication before deleting the account: the student returns to the deletion page whether it succeeded or failed. */
export function googleReauthRequest(locale: Locale) {
  const deletePage = prefixed(locale, "/settings/delete");
  return {
    provider: "google" as const,
    callbackURL: deletePage,
    errorCallbackURL: deletePage,
  };
}

export type SignInErrorRoute =
  | { kind: "none" }
  | { kind: "join"; query: { method: "google"; notice: "no-account"; next: string } }
  | { kind: "message"; key: AuthErrorKey };

/* `?error=` on the sign-in page after Google: an email with no account is redirected to sign-up
   in Google mode, and anything else becomes a message in the form. */
export function signInErrorRoute(
  code: string | null | undefined,
  next: string,
): SignInErrorRoute {
  const key = oauthErrorKey(code);
  if (!key) return { kind: "none" };
  if (key === "noAccountYet") {
    return {
      kind: "join",
      query: { method: "google", notice: "no-account", next: safeNext(next) },
    };
  }
  return { kind: "message", key };
}

/* An account with a password has a `credential` provider record; a Google-only account does not. */
export function hasPasswordAccount(accounts: readonly { providerId: string }[]) {
  return accounts.some((account) => account.providerId === "credential");
}

/* The university step's draft survives the Google journey so the student does not pick again after an error.
   Success does not return to the join page (a new or existing account is linked, and both land on the destination),
   so the draft is cleared when a signed-in account appears on any screen (`useAccount`), and it has a short lifetime as a safeguard. */
const DRAFT_KEY = "becan:join-google";
const DRAFT_TTL_MS = 10 * 60 * 1000;

export function saveGoogleJoinDraft(fields: GoogleSignUpFields, now = Date.now()) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...fields, savedAt: now }));
  } catch {
    /* Blocked storage does not block sign-up. */
  }
}

export function clearGoogleJoinDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* Blocked storage does not block sign-in. */
  }
}

export function takeGoogleJoinDraft(now = Date.now()): GoogleSignUpFields | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    sessionStorage.removeItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const { phoneNumber, institutionId, majorId, savedAt } = parsed as Record<string, unknown>;
    if (typeof savedAt !== "number" || now - savedAt > DRAFT_TTL_MS) return null;
    return typeof phoneNumber === "string" && typeof institutionId === "string" &&
      typeof majorId === "string"
      ? { phoneNumber, institutionId, majorId }
      : null;
  } catch {
    return null;
  }
}
