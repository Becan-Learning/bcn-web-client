// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ar, authRig, renderForm, resetAuthRig } from "@/components/auth/auth-rig.test-helper";
import { VerifyEmailForm } from "./verify-email-form";

vi.mock("@/lib/auth/client", async () => (await import("@/components/auth/auth-rig.test-helper")).clientModule());
vi.mock("@/i18n/navigation", async () => (await import("@/components/auth/auth-rig.test-helper")).navigationModule());
/* The card is the page shell (header, footer, mascot): it has nothing to do with the decisions under test. */
vi.mock("@/components/auth/auth-card", () => ({ AuthCard: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

/* After sign-up: the 60-second wait before another link, the resend with its refusals, a link that came back with an error, and the way on once the email is verified. */

const KEY = "becan:next";
const DESTINATION = "/c/ACC101";
const send = authRig.client.sendVerificationEmail;
const t = ar.VerifyEmail;
const errors = ar.Auth.Errors;

beforeEach(() => {
  sessionStorage.clear();
  resetAuthRig();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup(props: Partial<Parameters<typeof VerifyEmailForm>[0]> = {}, fakeTimers = false) {
  if (fakeTimers) vi.useFakeTimers({ shouldAdvanceTime: false });
  const user = userEvent.setup(fakeTimers ? { advanceTimers: vi.advanceTimersByTime } : undefined);
  renderForm(<VerifyEmailForm next={DESTINATION} email="" queryError="" title="" {...props} />);
  /* user-event waits on timers that stand still under fake timers, so the click there is a plain one followed by the pending promises. */
  const resend = () => fakeTimers
    ? act(async () => {
        screen.getByRole("button", { name: t.resend }).click();
        await vi.advanceTimersByTimeAsync(0);
      })
    : user.click(screen.getByRole("button", { name: t.resend }));
  /** The email field the screen shows when it has no usable address. */
  const typeEmail = (value: string) => user.type(screen.getByLabelText(t.email), value);
  return { user, resend, typeEmail };
}

describe("the wait before another link", () => {
  it("starts at 60 seconds when the screen has the address: the button is disabled and the counter shows", () => {
    setup({ email: "sara@example.com" }, true);
    expect((screen.getByRole("button", { name: t.resend }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(t.cooldown.replace("{seconds}", "60"))).toBeTruthy();
    expect(screen.getByText("sara@example.com")).toBeTruthy();
    expect(screen.queryByLabelText(t.email)).toBeNull();
  });

  it("counts down and opens the button after the 60 seconds, and a press sends the link", async () => {
    const { resend } = setup({ email: "sara@example.com" }, true);
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(screen.getByText(t.cooldown.replace("{seconds}", "30"))).toBeTruthy();
    act(() => { vi.advanceTimersByTime(30_000); });
    expect((screen.getByRole("button", { name: t.resend }) as HTMLButtonElement).disabled).toBe(false);
    await resend();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("restarts after a successful send", async () => {
    const { resend } = setup({ email: "sara@example.com" }, true);
    act(() => { vi.advanceTimersByTime(60_000); });
    await resend();
    expect(screen.getByText(t.sent)).toBeTruthy();
    expect((screen.getByRole("button", { name: t.resend }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(t.cooldown.replace("{seconds}", "60"))).toBeTruthy();
  });

  it("does not start without an address or after a link error: the student can ask at once", () => {
    setup({ email: "" });
    expect((screen.getByRole("button", { name: t.resend }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/ثانية/)).toBeNull();
  });
});

describe("the resend", () => {
  it("sends the trimmed address with a link that carries the destination, then clears the stored copy", async () => {
    sessionStorage.setItem(KEY, DESTINATION);
    const { resend, typeEmail } = setup();
    await typeEmail("  sara@example.com ");
    await resend();
    expect(send).toHaveBeenCalledWith({
      email: "sara@example.com",
      callbackURL: `/verify-email?${new URLSearchParams({ next: DESTINATION })}`,
    });
    expect(await screen.findByText(t.sent)).toBeTruthy();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("rejects an invalid address, focuses the field and sends nothing", async () => {
    const { resend, typeEmail } = setup();
    await typeEmail("sara@");
    await resend();
    expect(screen.getByText(errors.invalidEmail)).toBeTruthy();
    expect(document.activeElement?.id).toBe("verify-email-address");
    expect(send).not.toHaveBeenCalled();
  });

  it("an address in the URL that is not valid is treated as no address", () => {
    setup({ email: "not-an-email" });
    expect(screen.getByLabelText(t.email)).toBeTruthy();
    expect((screen.getByRole("button", { name: t.resend }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("too many requests (status 429): the message, and the wait restarts", async () => {
    send.mockResolvedValueOnce({ data: null, error: { status: 429 } });
    const { resend, typeEmail } = setup();
    await typeEmail("sara@example.com");
    await resend();
    expect(await screen.findByText(errors.tooManyRequests)).toBeTruthy();
    expect(screen.queryByText(t.sent)).toBeNull();
    expect((screen.getByRole("button", { name: t.resend }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("any other refusal: the message, no wait, and the stored copy stays", async () => {
    sessionStorage.setItem(KEY, DESTINATION);
    send.mockResolvedValueOnce({ data: null, error: { code: "SOMETHING_NEW" } });
    const { resend, typeEmail } = setup();
    await typeEmail("sara@example.com");
    await resend();
    expect(await screen.findByText(errors.generic)).toBeTruthy();
    expect((screen.getByRole("button", { name: t.resend }) as HTMLButtonElement).disabled).toBe(false);
    expect(sessionStorage.getItem(KEY)).toBe(DESTINATION);
  });

  it("a thrown request: the generic message", async () => {
    send.mockRejectedValueOnce(new Error("network"));
    const { resend, typeEmail } = setup();
    await typeEmail("sara@example.com");
    await resend();
    expect(await screen.findByText(errors.generic)).toBeTruthy();
    expect((screen.getByRole("button", { name: t.resend }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("a link that came back with an error", () => {
  it("shows its message and the address field", () => {
    setup({ email: "sara@example.com", queryError: "TOKEN_EXPIRED" });
    expect(screen.getByRole("alert").textContent).toContain(errors.invalidToken);
    expect(screen.getByLabelText(t.email)).toBeTruthy();
  });

  it("a banned account gets the support link", () => {
    setup({ queryError: "BANNED_USER" });
    expect(screen.getByText(errors.accountBanned)).toBeTruthy();
    expect(screen.getByRole("link", { name: ar.Auth.Banned.contact })).toBeTruthy();
  });
});

describe("the way on", () => {
  it("an account whose email is verified goes to the destination, and the screen renders nothing", async () => {
    sessionStorage.setItem(KEY, DESTINATION);
    authRig.account.value = { emailVerified: true };
    setup({ email: "sara@example.com" });
    await waitFor(() => expect(authRig.router.replace).toHaveBeenCalledWith(DESTINATION));
    expect(sessionStorage.getItem(KEY)).toBeNull();
    expect(screen.queryByRole("button", { name: t.resend })).toBeNull();
  });

  it("a link that came back with an error is not skipped even when the account is verified", () => {
    authRig.account.value = { emailVerified: true };
    setup({ queryError: "TOKEN_EXPIRED" });
    expect(authRig.router.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("an account that is not verified yet stays on the screen", () => {
    authRig.account.value = { emailVerified: false };
    setup({ email: "sara@example.com" });
    expect(authRig.router.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: t.resend })).toBeTruthy();
  });

  it("renders nothing while the account loads and there is no address to show", () => {
    authRig.account.isPending = true;
    setup({ email: "" });
    expect(screen.queryByRole("button", { name: t.resend })).toBeNull();
  });

  it("links back to sign-in with the destination", () => {
    setup({ email: "sara@example.com" });
    expect(screen.getByRole("link", { name: t.signIn }).getAttribute("href"))
      .toBe(`/sign-in?${new URLSearchParams({ next: DESTINATION })}`);
  });
});
