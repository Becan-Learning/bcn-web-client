// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ar, authRig, renderForm, resetAuthRig } from "@/components/auth/auth-rig.test-helper";
import { TwoFactorForm } from "./two-factor-form";

vi.mock("@/lib/auth/client", async () => (await import("@/components/auth/auth-rig.test-helper")).clientModule());
vi.mock("@/i18n/navigation", async () => (await import("@/components/auth/auth-rig.test-helper")).navigationModule());

/* The second step of a sign-in: the authenticator code (sent on its own at the sixth digit), the backup code, and each refusal. */

const KEY = "becan:next";
const DESTINATION = "/session/ACC101/2";
const verifyTotp = authRig.client.twoFactor.verifyTotp;
const verifyBackup = authRig.client.twoFactor.verifyBackupCode;
const t = ar.TwoFactor;
const errors = ar.Auth.Errors;

beforeEach(() => {
  sessionStorage.clear();
  resetAuthRig();
});
afterEach(cleanup);

function setup() {
  const user = userEvent.setup();
  renderForm(<TwoFactorForm next={DESTINATION} />);
  const code = () => screen.getByLabelText(t.codeLabel);
  const backup = () => screen.getByLabelText(t.backupLabel);
  const useBackup = () => user.click(screen.getByRole("button", { name: t.useBackupCode }));
  return { user, code, backup, useBackup };
}

describe("the authenticator code", () => {
  it("is sent by itself at the sixth digit, then goes to the destination and clears the stored copy", async () => {
    sessionStorage.setItem(KEY, DESTINATION);
    const { user, code } = setup();
    await user.type(code(), "12345");
    expect(verifyTotp).not.toHaveBeenCalled();
    await user.type(code(), "6");
    expect(verifyTotp).toHaveBeenCalledWith({ code: "123456" });
    await waitFor(() => expect(authRig.router.replace).toHaveBeenCalledWith(DESTINATION));
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("takes Arabic-Indic digits and drops anything else", async () => {
    const { user, code } = setup();
    await user.type(code(), "١٢٣-٤٥٦");
    expect(verifyTotp).toHaveBeenCalledWith({ code: "123456" });
  });

  it("asks for six digits when the button is pressed with fewer, and sends nothing", async () => {
    const { user, code } = setup();
    await user.type(code(), "123");
    await user.click(screen.getByRole("button", { name: t.submit }));
    expect(screen.getByText(t.codeRequired)).toBeTruthy();
    expect(document.activeElement?.id).toBe("two-factor-code");
    expect(verifyTotp).not.toHaveBeenCalled();
  });

  it("a wrong code: the message, an empty field with focus, the stored destination kept", async () => {
    sessionStorage.setItem(KEY, DESTINATION);
    verifyTotp.mockResolvedValueOnce({ data: null, error: { code: "INVALID_CODE" } });
    const { user, code } = setup();
    await user.type(code(), "123456");
    expect(await screen.findByText(errors.invalidTwoFactorCode)).toBeTruthy();
    expect((code() as HTMLInputElement).value).toBe("");
    expect(document.activeElement?.id).toBe("two-factor-code");
    expect(authRig.router.replace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(KEY)).toBe(DESTINATION);
  });

  it("too many wrong codes (ACCOUNT_TEMPORARILY_LOCKED): the lock message", async () => {
    verifyTotp.mockResolvedValueOnce({ data: null, error: { code: "ACCOUNT_TEMPORARILY_LOCKED" } });
    const { user, code } = setup();
    await user.type(code(), "123456");
    expect(await screen.findByText(errors.twoFactorLocked)).toBeTruthy();
  });

  it("an expired second step replaces the form with a way back to sign-in that keeps the destination", async () => {
    verifyTotp.mockResolvedValueOnce({ data: null, error: { code: "INVALID_TWO_FACTOR_COOKIE" } });
    const { user, code } = setup();
    await user.type(code(), "123456");
    expect(await screen.findByText(errors.twoFactorExpired)).toBeTruthy();
    expect(screen.getByRole("link", { name: t.expiredAction }).getAttribute("href"))
      .toBe(`/sign-in?${new URLSearchParams({ next: DESTINATION })}`);
    expect(screen.queryByLabelText(t.codeLabel)).toBeNull();
  });

  it("a thrown request: the generic message, and the form works again", async () => {
    verifyTotp.mockRejectedValueOnce(new Error("network"));
    const { user, code } = setup();
    await user.type(code(), "123456");
    expect(await screen.findByText(errors.generic)).toBeTruthy();
    /* A thrown request leaves the digits in the field. */
    await user.clear(code());
    await user.type(code(), "654321");
    expect(verifyTotp).toHaveBeenCalledTimes(2);
  });

  it("does not send a second request while one is in flight", async () => {
    let finish!: (value: { error: null }) => void;
    verifyTotp.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { user, code } = setup();
    await user.type(code(), "123456");
    await user.click(screen.getByRole("button", { name: t.verifying }));
    expect(verifyTotp).toHaveBeenCalledTimes(1);
    await act(async () => finish({ error: null }));
    await waitFor(() => expect(authRig.router.replace).toHaveBeenCalledTimes(1));
  });
});

describe("the backup code", () => {
  it("is sent trimmed when the button is pressed, then goes to the destination", async () => {
    const { user, backup, useBackup } = setup();
    await useBackup();
    await user.type(backup(), "  abcd-1234 ");
    await user.click(screen.getByRole("button", { name: t.submit }));
    expect(verifyBackup).toHaveBeenCalledWith({ code: "abcd-1234" });
    expect(verifyTotp).not.toHaveBeenCalled();
    await waitFor(() => expect(authRig.router.replace).toHaveBeenCalledWith(DESTINATION));
  });

  it("asks for a code when the field is empty, and sends nothing", async () => {
    const { user, useBackup } = setup();
    await useBackup();
    await user.click(screen.getByRole("button", { name: t.submit }));
    expect(screen.getByText(t.backupRequired)).toBeTruthy();
    expect(document.activeElement?.id).toBe("two-factor-backup");
    expect(verifyBackup).not.toHaveBeenCalled();
  });

  it("a used or wrong code: the message and focus on the backup field", async () => {
    verifyBackup.mockResolvedValueOnce({ data: null, error: { code: "INVALID_BACKUP_CODE" } });
    const { user, backup, useBackup } = setup();
    await useBackup();
    await user.type(backup(), "used-code");
    await user.click(screen.getByRole("button", { name: t.submit }));
    expect(await screen.findByText(errors.invalidTwoFactorCode)).toBeTruthy();
    expect(document.activeElement?.id).toBe("two-factor-backup");
    expect(authRig.router.replace).not.toHaveBeenCalled();
  });

  it("switching back and forth clears the codes and the message", async () => {
    const { user, code, useBackup } = setup();
    await user.type(code(), "123");
    await user.click(screen.getByRole("button", { name: t.submit }));
    expect(screen.getByText(t.codeRequired)).toBeTruthy();
    await useBackup();
    expect(screen.queryByText(t.codeRequired)).toBeNull();
    await user.click(screen.getByRole("button", { name: t.useAuthenticator }));
    expect((code() as HTMLInputElement).value).toBe("");
  });
});

it("a visitor who is already signed in is sent on without the form", async () => {
  authRig.account.value = { emailVerified: true };
  setup();
  await waitFor(() => expect(authRig.router.replace).toHaveBeenCalledWith(DESTINATION));
});

it("links back to sign-in with the destination", () => {
  setup();
  expect(screen.getByRole("link", { name: t.signIn }).getAttribute("href"))
    .toBe(`/sign-in?${new URLSearchParams({ next: DESTINATION })}`);
});
