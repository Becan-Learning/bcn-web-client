// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ar, authRig, renderForm, resetAuthRig } from "@/components/auth/auth-rig.test-helper";
import { SignInForm } from "./sign-in-form";

vi.mock("@/lib/auth/client", async () => (await import("@/components/auth/auth-rig.test-helper")).clientModule());
vi.mock("@/i18n/navigation", async () => (await import("@/components/auth/auth-rig.test-helper")).navigationModule());

/* Every way a sign-in can end, on the real form with a fake `authClient`. For each failure: the message, and the field that receives focus. */

const KEY = "becan:next";
const DESTINATION = "/session/ACC101/2";
const signIn = authRig.client.signIn.email;
const errors = ar.Auth.Errors;

beforeEach(() => {
  sessionStorage.clear();
  resetAuthRig();
});
afterEach(cleanup);

function setup(props: Partial<Parameters<typeof SignInForm>[0]> = {}) {
  const user = userEvent.setup();
  renderForm(<SignInForm next={DESTINATION} resetSuccess={false} {...props} />);
  const submit = async (email = "student@example.com", password = "correct-horse") => {
    if (email) await user.type(screen.getByLabelText(ar.SignIn.email), email);
    if (password) await user.type(screen.getByLabelText(ar.SignIn.password), password);
    await user.click(screen.getByRole("button", { name: ar.SignIn.submit }));
  };
  return { user, submit };
}
const focused = () => document.activeElement?.id;

describe("what is checked before anything is sent", () => {
  it("rejects an invalid email and focuses the email field", async () => {
    const { submit } = setup();
    await submit("not-an-email", "correct-horse");
    expect(screen.getByText(errors.invalidEmail)).toBeTruthy();
    expect(focused()).toBe("sign-in-email");
    expect(signIn).not.toHaveBeenCalled();
  });

  it("rejects an empty email", async () => {
    const { submit } = setup();
    await submit("", "correct-horse");
    expect(screen.getByText(errors.invalidEmail)).toBeTruthy();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("asks for the password and focuses it", async () => {
    const { submit } = setup();
    await submit("student@example.com", "");
    expect(screen.getByText(ar.SignIn.passwordRequired)).toBeTruthy();
    expect(focused()).toBe("sign-in-password");
    expect(signIn).not.toHaveBeenCalled();
  });

  it("clears the message once the student edits a field", async () => {
    const { user, submit } = setup();
    await submit("not-an-email", "x");
    await user.type(screen.getByLabelText(ar.SignIn.email), "a");
    expect(screen.queryByText(errors.invalidEmail)).toBeNull();
  });
});

describe("the request", () => {
  /* A type="email" field drops surrounding spaces by itself (the browser and jsdom both sanitize its value), so the `.trim()` in the request cannot be observed from the screen; this pins the body. */
  it("sends the trimmed email, and a verification link that carries the destination", async () => {
    const { submit } = setup();
    await submit("  student@example.com  ");
    expect(signIn).toHaveBeenCalledTimes(1);
    const [body] = signIn.mock.calls[0] as unknown as [Record<string, string>];
    expect(body).toEqual({
      email: "student@example.com",
      password: "correct-horse",
      callbackURL: `/verify-email?${new URLSearchParams({ next: DESTINATION })}`,
    });
  });

  it("keeps the library from navigating on its own: the locale router replaces the page", async () => {
    const { submit } = setup();
    await submit();
    const [, options] = signIn.mock.calls[0] as unknown as [unknown, { onSuccess(context: { data: { redirect?: boolean } }): void }];
    const context = { data: { redirect: true } };
    options.onSuccess(context);
    expect(context.data.redirect).toBe(false);
  });

  it("ignores a second submit while the first is in flight", async () => {
    let finish!: (value: { data: unknown; error: null }) => void;
    signIn.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { submit } = setup();
    await submit();
    const button = screen.getByRole("button", { name: ar.SignIn.submitting });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    /* The disabled fieldset keeps the keyboard out, so the guard in the handler is reached through the form's own event. */
    fireEvent.submit(button.closest("form")!);
    expect(signIn).toHaveBeenCalledTimes(1);
    await act(async () => finish({ data: { user: { id: "u1" } }, error: null }));
    expect(screen.getByRole("button", { name: ar.SignIn.submit })).toBeTruthy();
  });
});

describe("when the server refuses", () => {
  const refuse = async (error: { code?: string; status?: number }) => {
    signIn.mockResolvedValueOnce({ data: null, error });
    const setupResult = setup();
    await setupResult.submit();
    return setupResult;
  };

  it("INVALID_EMAIL_OR_PASSWORD: the message is on the password field, which has focus", async () => {
    await refuse({ code: "INVALID_EMAIL_OR_PASSWORD" });
    expect(screen.getByText(errors.invalidCredentials)).toBeTruthy();
    expect(focused()).toBe("sign-in-password");
    expect(screen.getByLabelText(ar.SignIn.password).getAttribute("aria-invalid")).toBe("true");
  });

  it("INVALID_PASSWORD: the password field", async () => {
    await refuse({ code: "INVALID_PASSWORD" });
    expect(screen.getByText(errors.invalidPassword)).toBeTruthy();
    expect(focused()).toBe("sign-in-password");
  });

  it("INVALID_EMAIL: the email field", async () => {
    await refuse({ code: "INVALID_EMAIL" });
    expect(screen.getByText(errors.invalidEmail)).toBeTruthy();
    expect(focused()).toBe("sign-in-email");
    expect(screen.getByLabelText(ar.SignIn.email).getAttribute("aria-invalid")).toBe("true");
  });

  it("BANNED_USER: the form message with the support link", async () => {
    await refuse({ code: "BANNED_USER" });
    expect(screen.getByText(errors.accountBanned)).toBeTruthy();
    expect(screen.getByRole("link", { name: ar.Auth.Banned.contact }).getAttribute("href")).toBe("/contact");
    expect(focused()).toBe("sign-in-form");
  });

  it("too many requests (status 429): the form message, no support link", async () => {
    await refuse({ status: 429 });
    expect(screen.getByText(errors.tooManyRequests)).toBeTruthy();
    expect(screen.queryByRole("link", { name: ar.Auth.Banned.contact })).toBeNull();
    expect(focused()).toBe("sign-in-form");
  });

  it("an unknown code: the generic message on the form", async () => {
    await refuse({ code: "SOMETHING_NEW" });
    expect(screen.getByText(errors.generic)).toBeTruthy();
    expect(focused()).toBe("sign-in-form");
  });

  it("a refusal keeps the stored destination and does not navigate", async () => {
    await refuse({ code: "INVALID_EMAIL_OR_PASSWORD" });
    expect(sessionStorage.getItem(KEY)).toBe(DESTINATION);
    expect(authRig.router.replace).not.toHaveBeenCalled();
  });

  it("a thrown request: the generic message, and the form works again", async () => {
    signIn.mockRejectedValueOnce(new Error("network"));
    const { submit } = setup();
    await submit();
    expect(screen.getByText(errors.generic)).toBeTruthy();
    expect(focused()).toBe("sign-in-form");
    expect((screen.getByRole("button", { name: ar.SignIn.submit }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("when the sign-in is accepted", () => {
  it("EMAIL_NOT_VERIFIED: goes to /verify-email with the email and the return path, and clears the stored copy", async () => {
    signIn.mockResolvedValueOnce({ data: null, error: { code: "EMAIL_NOT_VERIFIED" } });
    const { submit } = setup();
    await submit("  student@example.com ");
    expect(authRig.router.replace).toHaveBeenCalledWith(
      `/verify-email?${new URLSearchParams({ email: "student@example.com", next: DESTINATION })}`,
    );
    expect(sessionStorage.getItem(KEY)).toBeNull();
    expect(screen.queryByText(errors.emailNotVerified)).toBeNull();
  });

  it("two-step verification: goes to /two-factor and keeps the stored destination", async () => {
    signIn.mockResolvedValueOnce({ data: { twoFactorRedirect: true }, error: null });
    const { submit } = setup();
    await submit();
    expect(authRig.router.replace).toHaveBeenCalledTimes(1);
    expect(authRig.router.replace).toHaveBeenCalledWith(`/two-factor?${new URLSearchParams({ next: DESTINATION })}`);
    expect(sessionStorage.getItem(KEY)).toBe(DESTINATION);
  });

  it("a signed-in answer with a user: goes to the destination and clears the stored copy", async () => {
    signIn.mockResolvedValueOnce({ data: { user: { id: "u1" } }, error: null });
    const { submit } = setup();
    await submit();
    expect(authRig.router.replace).toHaveBeenCalledWith(DESTINATION);
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("a signed-in answer with only a token: goes to the destination", async () => {
    signIn.mockResolvedValueOnce({ data: { token: "t" }, error: null });
    const { submit } = setup();
    await submit();
    expect(authRig.router.replace).toHaveBeenCalledWith(DESTINATION);
  });

  it("an answer of an unknown shape is not a success: the generic message, no navigation, the stored copy stays", async () => {
    signIn.mockResolvedValueOnce({ data: {}, error: null });
    const { submit } = setup();
    await submit();
    expect(screen.getByText(errors.generic)).toBeTruthy();
    expect(authRig.router.replace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(KEY)).toBe(DESTINATION);
  });

  it("the destination without `next` comes from the stored copy", async () => {
    sessionStorage.setItem(KEY, "/c/ECO201");
    signIn.mockResolvedValueOnce({ data: { user: { id: "u1" } }, error: null });
    const { submit } = setup({ next: "" });
    await submit();
    expect(authRig.router.replace).toHaveBeenCalledWith("/c/ECO201");
  });

  it("a visitor who is already signed in is sent on without the form", async () => {
    authRig.account.value = { emailVerified: true };
    setup();
    await waitFor(() => expect(authRig.router.replace).toHaveBeenCalledWith(DESTINATION));
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
});

describe("Google", () => {
  const google = () => screen.getByRole("button", { name: ar.SignIn.google });

  it("starts with the destination and clears the stored copy", async () => {
    const { user } = setup();
    await user.click(google());
    expect(authRig.client.signIn.social).toHaveBeenCalledWith(expect.objectContaining({
      provider: "google",
      callbackURL: DESTINATION,
      errorCallbackURL: `/sign-in?${new URLSearchParams({ next: DESTINATION })}`,
    }));
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("a refusal before the redirect shows the message on the form, with the support link for a banned account", async () => {
    authRig.client.signIn.social.mockResolvedValueOnce({ data: null, error: { code: "BANNED_USER" } });
    const { user } = setup();
    await user.click(google());
    expect(await screen.findByText(errors.accountBanned)).toBeTruthy();
    expect(screen.getByRole("link", { name: ar.Auth.Banned.contact })).toBeTruthy();
    expect(focused()).toBe("sign-in-form");
  });

  it("an error that came back from Google is shown on the form at once", () => {
    setup({ oauthErrorKey: "googleCancelled" });
    expect(screen.getByText(errors.googleCancelled)).toBeTruthy();
    expect(focused()).toBe("sign-in-form");
  });

  it("a banned account that came back from Google gets the support link", () => {
    setup({ oauthErrorKey: "accountBanned" });
    expect(screen.getByRole("link", { name: ar.Auth.Banned.contact })).toBeTruthy();
  });
});

it("shows the password-changed note after a reset", () => {
  setup({ resetSuccess: true });
  expect(screen.getByRole("status").textContent).toBe(ar.SignIn.resetSuccess);
});
