const ERROR_KEYS = {
  USER_ALREADY_EXISTS: "emailTaken",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "emailTaken",
  INVALID_EMAIL_OR_PASSWORD: "invalidCredentials",
  EMAIL_NOT_VERIFIED: "emailNotVerified",
  /* The server's English message for this code is never shown; we show our own translated text. */
  BANNED_USER: "accountBanned",
  PASSWORD_TOO_SHORT: "passwordTooShort",
  PASSWORD_TOO_LONG: "passwordTooLong",
  INVALID_EMAIL: "invalidEmail",
  INVALID_PASSWORD: "invalidPassword",
  INVALID_TOKEN: "invalidToken",
  TOKEN_EXPIRED: "invalidToken",
  TOO_MANY_REQUESTS: "tooManyRequests",
  INVALID_PHONE_NUMBER: "invalidPhoneNumber",
  PHONE_NUMBER_TAKEN: "phoneNumberTaken",
  INVALID_INSTITUTION: "invalidInstitution",
  INVALID_MAJOR: "invalidMajor",
  /* An admin signs in with password and two-step verification only; the server rejects Google for them. */
  ADMIN_GOOGLE_FORBIDDEN: "adminGoogleForbidden",
  /* A wrong two-step verification code (app or backup) gets a single message. */
  INVALID_CODE: "invalidTwoFactorCode",
  INVALID_BACKUP_CODE: "invalidTwoFactorCode",
  /* The second-step cookie is temporary (10 minutes); its absence means sign-in never started or has expired. */
  INVALID_TWO_FACTOR_COOKIE: "twoFactorExpired",
  ACCOUNT_TEMPORARILY_LOCKED: "twoFactorLocked",
  /* Deleting an account without a password requires a fresh session (`SESSION_EXPIRED` in Better Auth). */
  SESSION_EXPIRED: "sessionNotFresh",
  /* Return codes from Google arrive in `?error=` in lowercase (oauth/errors in Better Auth).
     `signup_disabled` means the Google email has no account with us. */
  signup_disabled: "noAccountYet",
  access_denied: "googleCancelled",
  /* The server does not trust Google alone for linking: the existing account's email must also be verified. */
  account_not_linked: "googleAccountNotLinked",
  /* An unverified Google email on a new sign-up: the account was created and a verification link was sent, with no session. */
  email_not_verified: "googleEmailNotVerified",
} as const;

export type AuthErrorKey =
  | (typeof ERROR_KEYS)[keyof typeof ERROR_KEYS]
  | "googleFailed"
  | "generic";

export function authErrorKey(error: { code?: string; status?: number } | null | undefined): AuthErrorKey {
  if (error?.status === 429) return "tooManyRequests";
  const code = error?.code;
  return code && Object.hasOwn(ERROR_KEYS, code) ? ERROR_KEYS[code as keyof typeof ERROR_KEYS] : "generic";
}

/* The `?error=` code returned from Google: a known one is translated, and any other lowercase OAuth code
   (`account_not_linked` · `state_mismatch` …) gets one message about Google failing instead of `generic`. */
export function oauthErrorKey(code: string | null | undefined): AuthErrorKey | null {
  if (!code) return null;
  const key = authErrorKey({ code });
  if (key !== "generic") return key;
  return /^[a-z][a-z0-9_]*$/.test(code) ? "googleFailed" : "generic";
}
