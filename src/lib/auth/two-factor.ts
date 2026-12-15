export const TOTP_LENGTH = 6;

export type SignInOutcome = "twoFactor" | "signedIn" | "unknown";

/* What did `signIn.email` return without an error? The server answers 200 in two different cases:
   an account with two-step verification (`twoFactorRedirect` and a temporary cookie with no session), or a full sign-in (user/token).
   We do not treat any other shape as success, so we do not silently bounce back to the page. */
export function signInOutcome(data: unknown): SignInOutcome {
  if (typeof data !== "object" || data === null) return "unknown";
  const body = data as Record<string, unknown>;
  if (body.twoFactorRedirect === true) return "twoFactor";
  const user = body.user;
  const hasUser = typeof user === "object" && user !== null &&
    typeof (user as Record<string, unknown>).id === "string";
  const hasToken = typeof body.token === "string" && body.token !== "";
  return hasUser || hasToken ? "signedIn" : "unknown";
}

/* Eastern Arabic (٠-٩) and Persian (۰-۹) digits are converted to ASCII; anything else that is not a digit is dropped. */
export function normalizeTotpCode(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "")
    .slice(0, TOTP_LENGTH);
}
