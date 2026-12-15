// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ar, authRig, renderForm, resetAuthRig } from "@/components/auth/auth-rig.test-helper";
import { ResetPasswordForm } from "./reset-password-form";

vi.mock("@/lib/auth/client", async () => (await import("@/components/auth/auth-rig.test-helper")).clientModule());
vi.mock("@/i18n/navigation", async () => (await import("@/components/auth/auth-rig.test-helper")).navigationModule());

/* Choosing a new password from the emailed link: a link that cannot work, the password limits, and each outcome of the request. */

const DESTINATION = "/c/ACC101";
const reset = authRig.client.resetPassword;
const t = ar.ResetPassword;
const errors = ar.Auth.Errors;

beforeEach(() => {
  sessionStorage.clear();
  resetAuthRig();
});
afterEach(cleanup);

function setup(props: Partial<Parameters<typeof ResetPasswordForm>[0]> = {}) {
  const user = userEvent.setup();
  renderForm(<ResetPasswordForm next={DESTINATION} token="tok123" queryError="" {...props} />);
  const submit = async (password: string, paste = false) => {
    const field = screen.getByLabelText(t.password);
    if (paste) {
      await user.click(field);
      await user.paste(password);
    } else if (password) {
      await user.type(field, password);
    }
    await user.click(screen.getByRole("button", { name: t.submit }));
  };
  return { user, submit };
}

describe("a link that cannot work", () => {
  it("shows the invalid-link message and no form when the token is missing", () => {
    setup({ token: "" });
    expect(screen.getByText(errors.invalidToken)).toBeTruthy();
    expect(screen.queryByLabelText(t.password)).toBeNull();
  });

  it("shows the invalid-link message when the link came back with an error", () => {
    setup({ queryError: "INVALID_TOKEN" });
    expect(screen.getByText(errors.invalidToken)).toBeTruthy();
    expect(screen.queryByLabelText(t.password)).toBeNull();
  });

  it("offers a new link that keeps the destination", () => {
    setup({ token: "" });
    expect(screen.getByRole("link", { name: t.requestLink }).getAttribute("href"))
      .toBe(`/forgot-password?${new URLSearchParams({ next: DESTINATION })}`);
  });

  it("the server calling the token expired replaces the form with the same message", async () => {
    reset.mockResolvedValueOnce({ data: null, error: { code: "TOKEN_EXPIRED" } });
    const { submit } = setup();
    await submit("correct-horse");
    expect(await screen.findByText(errors.invalidToken)).toBeTruthy();
    expect(screen.queryByLabelText(t.password)).toBeNull();
    expect(authRig.router.replace).not.toHaveBeenCalled();
  });
});

describe("the password", () => {
  it("rejects fewer than 8 characters, focuses the field and sends nothing", async () => {
    const { submit } = setup();
    await submit("short");
    expect(screen.getByText(errors.passwordTooShort)).toBeTruthy();
    expect(document.activeElement?.id).toBe("reset-password-new");
    expect(reset).not.toHaveBeenCalled();
  });

  it("rejects more than 128 characters", async () => {
    const { submit } = setup();
    await submit("x".repeat(129), true);
    expect(screen.getByText(errors.passwordTooLong)).toBeTruthy();
    expect(reset).not.toHaveBeenCalled();
  });

  it("accepts 8 and 128 characters", async () => {
    const eight = setup();
    await eight.submit("12345678");
    expect(reset).toHaveBeenCalledWith({ newPassword: "12345678", token: "tok123" });
    cleanup();
    const max = setup();
    await max.submit("x".repeat(128), true);
    expect(reset).toHaveBeenLastCalledWith({ newPassword: "x".repeat(128), token: "tok123" });
  });

  it("clears the message when the student edits the password", async () => {
    const { user, submit } = setup();
    await submit("short");
    await user.type(screen.getByLabelText(t.password), "x");
    expect(screen.queryByText(errors.passwordTooShort)).toBeNull();
  });
});

describe("the request", () => {
  it("success: goes to sign-in with the destination and the reset notice", async () => {
    const { submit } = setup();
    await submit("correct-horse");
    expect(reset).toHaveBeenCalledWith({ newPassword: "correct-horse", token: "tok123" });
    expect(authRig.router.replace).toHaveBeenCalledWith(
      `/sign-in?${new URLSearchParams({ next: DESTINATION, reset: "success" })}`,
    );
  });

  it("a server refusal about the password: its message, and no navigation", async () => {
    reset.mockResolvedValueOnce({ data: null, error: { code: "PASSWORD_TOO_SHORT" } });
    const { submit } = setup();
    await submit("correct-horse");
    expect(await screen.findByText(errors.passwordTooShort)).toBeTruthy();
    expect(authRig.router.replace).not.toHaveBeenCalled();
  });

  it("an unknown refusal: the generic message", async () => {
    reset.mockResolvedValueOnce({ data: null, error: { code: "SOMETHING_NEW" } });
    const { submit } = setup();
    await submit("correct-horse");
    expect(await screen.findByText(errors.generic)).toBeTruthy();
  });

  it("a thrown request: the generic message, and the form works again", async () => {
    reset.mockRejectedValueOnce(new Error("network"));
    const { submit } = setup();
    await submit("correct-horse");
    expect(await screen.findByText(errors.generic)).toBeTruthy();
    expect((screen.getByRole("button", { name: t.submit }) as HTMLButtonElement).disabled).toBe(false);
  });
});
