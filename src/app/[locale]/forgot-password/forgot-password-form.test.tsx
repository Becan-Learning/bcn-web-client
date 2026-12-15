// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ar, authRig, renderForm, resetAuthRig } from "@/components/auth/auth-rig.test-helper";
import { ForgotPasswordForm } from "./forgot-password-form";

vi.mock("@/lib/auth/client", async () => (await import("@/components/auth/auth-rig.test-helper")).clientModule());
vi.mock("@/i18n/navigation", async () => (await import("@/components/auth/auth-rig.test-helper")).navigationModule());

/* Asking for a password-reset link: the email check, the link the email will carry, and each refusal. */

const DESTINATION = "/c/ACC101";
const request = authRig.client.requestPasswordReset;
const t = ar.ForgotPassword;
const errors = ar.Auth.Errors;

beforeEach(() => {
  sessionStorage.clear();
  resetAuthRig();
});
afterEach(cleanup);

function setup(locale: "ar" | "en" = "ar") {
  const user = userEvent.setup();
  renderForm(<ForgotPasswordForm next={DESTINATION} />, locale);
  const submit = async (email: string) => {
    if (email) await user.type(screen.getByRole("textbox"), email);
    await user.click(screen.getByRole("button"));
  };
  return { user, submit };
}

describe("the email", () => {
  it("rejects an invalid email, focuses the field and sends nothing", async () => {
    const { submit } = setup();
    await submit("sara@");
    expect(screen.getByText(errors.invalidEmail)).toBeTruthy();
    expect(document.activeElement?.id).toBe("forgot-password-email");
    expect(request).not.toHaveBeenCalled();
  });

  it("rejects an empty email", async () => {
    const { submit } = setup();
    await submit("");
    expect(screen.getByText(errors.invalidEmail)).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });

  it("clears the message when the student edits the email", async () => {
    const { user, submit } = setup();
    await submit("sara@");
    await user.type(screen.getByRole("textbox"), "x");
    expect(screen.queryByText(errors.invalidEmail)).toBeNull();
  });
});

describe("the request", () => {
  it("sends the trimmed email and a reset link that carries the destination", async () => {
    const { submit } = setup();
    await submit("  sara@example.com ");
    expect(request).toHaveBeenCalledWith({
      email: "sara@example.com",
      redirectTo: `/reset-password?${new URLSearchParams({ next: DESTINATION })}`,
    });
  });

  it("puts the English prefix on the reset link", async () => {
    const { user } = setup("en");
    await user.type(screen.getByRole("textbox"), "sara@example.com");
    await user.keyboard("{Enter}");
    expect(request).toHaveBeenCalledWith({
      email: "sara@example.com",
      redirectTo: `/en/reset-password?${new URLSearchParams({ next: DESTINATION })}`,
    });
  });

  it("confirms without saying whether the account exists, and drops the form", async () => {
    const { submit } = setup();
    await submit("sara@example.com");
    expect((await screen.findByRole("status")).textContent).toBe(t.confirmation);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("too many requests (status 429): the message, and the form stays", async () => {
    request.mockResolvedValueOnce({ data: null, error: { status: 429 } });
    const { submit } = setup();
    await submit("sara@example.com");
    expect(await screen.findByText(errors.tooManyRequests)).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("an unknown refusal: the generic message", async () => {
    request.mockResolvedValueOnce({ data: null, error: { code: "SOMETHING_NEW" } });
    const { submit } = setup();
    await submit("sara@example.com");
    expect(await screen.findByText(errors.generic)).toBeTruthy();
  });

  it("a thrown request: the generic message, and the form works again", async () => {
    request.mockRejectedValueOnce(new Error("network"));
    const { submit } = setup();
    await submit("sara@example.com");
    expect(await screen.findByText(errors.generic)).toBeTruthy();
    expect((screen.getByRole("button", { name: t.submit }) as HTMLButtonElement).disabled).toBe(false);
  });
});

it("links back to sign-in with the destination", () => {
  setup();
  expect(screen.getByRole("link", { name: t.signIn }).getAttribute("href"))
    .toBe(`/sign-in?${new URLSearchParams({ next: DESTINATION })}`);
});
