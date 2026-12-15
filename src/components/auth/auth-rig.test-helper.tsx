import type { ComponentProps, ReactElement } from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

/* The fakes the auth form tests share: a stand-in for `authClient` (the Better Auth client), a stand-in for the account hook, and
   a recording router. A test file wires them in with

     vi.mock("@/lib/auth/client", async () => (await import("./auth-rig.test-helper")).clientModule());
     vi.mock("@/i18n/navigation", async () => (await import("./auth-rig.test-helper")).navigationModule());

   so the forms and `useAuthReturn` run unchanged on top of them. Every call returns what the test queued with `mockResolvedValueOnce`;
   with nothing queued a call resolves to `{ data: null, error: null }`. */

type Result = { data?: unknown; error?: { code?: string; status?: number } | null };
const ok = async (): Promise<Result> => ({ data: null, error: null });

export const authRig = {
  client: {
    signIn: { email: vi.fn(ok), social: vi.fn(ok) },
    signUp: { email: vi.fn(ok) },
    twoFactor: { verifyTotp: vi.fn(ok), verifyBackupCode: vi.fn(ok) },
    sendVerificationEmail: vi.fn(ok),
    requestPasswordReset: vi.fn(ok),
    resetPassword: vi.fn(ok),
  },
  /* What `useAccount` answers: `null` is a signed-out visitor. */
  account: { value: null as { emailVerified?: boolean } | null, isPending: false },
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
};

/** Resets every fake to its default (signed out, every call succeeds); call it in `beforeEach`. */
export function resetAuthRig() {
  const calls = [
    authRig.client.signIn.email, authRig.client.signIn.social, authRig.client.signUp.email,
    authRig.client.twoFactor.verifyTotp, authRig.client.twoFactor.verifyBackupCode,
    authRig.client.sendVerificationEmail, authRig.client.requestPasswordReset, authRig.client.resetPassword,
  ];
  for (const call of calls) call.mockReset().mockImplementation(ok);
  for (const call of Object.values(authRig.router)) call.mockReset();
  authRig.account.value = null;
  authRig.account.isPending = false;
}

/** The module `@/lib/auth/client` is replaced with. */
export function clientModule() {
  return {
    authClient: authRig.client,
    useAccount: () => ({ account: authRig.account.value, isPending: authRig.account.isPending }),
  };
}

/** The module `@/i18n/navigation` is replaced with: a recording router and a plain anchor for `Link`. */
export function navigationModule() {
  return {
    useRouter: () => authRig.router,
    Link: (props: ComponentProps<"a">) => <a {...props} />,
  };
}

/** Renders a form inside the message provider for `locale` (Arabic by default). */
export function renderForm(node: ReactElement, locale: "ar" | "en" = "ar") {
  return render(<NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">{node}</NextIntlClientProvider>);
}

export { ar, en };
