// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authRig, resetAuthRig } from "./auth-rig.test-helper";
import { useAuthReturn, useSignedInRedirect } from "./use-auth-return";

vi.mock("@/lib/auth/client", async () => (await import("./auth-rig.test-helper")).clientModule());
vi.mock("@/i18n/navigation", async () => (await import("./auth-rig.test-helper")).navigationModule());

/* Where the student goes after sign-in: the destination (`next`) is stored in `sessionStorage` so it survives the email-link round trip, and is read back when the URL no longer carries it. */

const KEY = "becan:next";
const wrapper = (locale: "ar" | "en") => {
  function IntlWrapper({ children }: { children: ReactNode }) {
    return <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">{children}</NextIntlClientProvider>;
  }
  return IntlWrapper;
};
const hook = (next: string, remember?: boolean, locale: "ar" | "en" = "ar") =>
  renderHook(({ next, remember }) => useAuthReturn(next, remember), {
    initialProps: { next, remember },
    wrapper: wrapper(locale),
  });

beforeEach(() => {
  sessionStorage.clear();
  resetAuthRig();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("when the destination is stored", () => {
  it("stores the destination from `next` on mount", () => {
    hook("/c/ACC101");
    expect(sessionStorage.getItem(KEY)).toBe("/c/ACC101");
  });

  it("stores a safe destination, not the raw value, when `next` is unsafe", () => {
    const { result } = hook("//evil.example/steal");
    expect(sessionStorage.getItem(KEY)).toBe("/home");
    expect(result.current.destination).toBe("/home");
  });

  it("stores nothing when `remember` is off (the screens that only pass the destination along)", () => {
    hook("/c/ACC101", false);
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("stores nothing when the URL has no `next`", () => {
    hook("");
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("does not fail when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    const { result } = hook("/c/ACC101");
    expect(result.current.destination).toBe("/c/ACC101");
  });
});

describe("when the stored destination is read", () => {
  it("reads the stored destination when the URL has no `next`", () => {
    sessionStorage.setItem(KEY, "/session/ACC101/2");
    const { result } = hook("");
    expect(result.current.destination).toBe("/session/ACC101/2");
  });

  it("prefers `next` from the URL over the stored one", () => {
    /* `remember` is off so the mount does not overwrite the stored copy with `next`: both values are really there. */
    sessionStorage.setItem(KEY, "/session/ACC101/2");
    const { result } = hook("/c/ECO201", false);
    expect(result.current.destination).toBe("/c/ECO201");
  });

  it("falls back to /home when nothing is stored", () => {
    expect(hook("").result.current.destination).toBe("/home");
  });

  it("does not trust an unsafe stored value", () => {
    sessionStorage.setItem(KEY, "//evil.example");
    expect(hook("").result.current.destination).toBe("/home");
  });

  it("falls back to /home when there is no `next` and reading storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    expect(hook("").result.current.destination).toBe("/home");
  });

  it("uses `next` without touching storage when the URL has it", () => {
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    expect(hook("/c/ACC101").result.current.destination).toBe("/c/ACC101");
    expect(read).not.toHaveBeenCalled();
  });

  it("builds the callback links from the destination and the interface language", () => {
    const ar = hook("/c/ACC101").result.current;
    expect(ar.callbackURL).toBe("/c/ACC101");
    expect(ar.verifyCallbackURL).toBe(`/verify-email?${new URLSearchParams({ next: "/c/ACC101" })}`);
    const en = hook("/c/ACC101", true, "en").result.current;
    expect(en.callbackURL).toBe("/en/c/ACC101");
    expect(en.verifyCallbackURL).toBe(`/en/verify-email?${new URLSearchParams({ next: "/c/ACC101" })}`);
  });
});

describe("when the stored destination is cleared", () => {
  it("removes the stored copy", () => {
    const { result } = hook("/c/ACC101");
    act(() => result.current.clearReturn());
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("keeps the destination of the links already open on the screen", () => {
    sessionStorage.setItem(KEY, "/session/ACC101/2");
    const { result, rerender } = hook("");
    act(() => result.current.clearReturn());
    /* A later render reads storage again: the destination must not fall back to /home. */
    rerender({ next: "", remember: undefined });
    expect(result.current.destination).toBe("/session/ACC101/2");
  });

  it("follows a new `next` after clearing", () => {
    const { result, rerender } = hook("/c/ACC101");
    act(() => result.current.clearReturn());
    rerender({ next: "/c/ECO201", remember: undefined });
    expect(result.current.destination).toBe("/c/ECO201");
  });

  it("does not fail when storage is blocked", () => {
    const { result } = hook("/c/ACC101");
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    expect(() => act(() => result.current.clearReturn())).not.toThrow();
    expect(result.current.destination).toBe("/c/ACC101");
  });
});

describe("a visitor who is already signed in", () => {
  const redirect = (destination = "/c/ACC101") => {
    const clearReturn = vi.fn();
    renderHook(() => useSignedInRedirect(destination, clearReturn));
    return clearReturn;
  };

  it("clears the stored destination and is sent to it", () => {
    authRig.account.value = { emailVerified: true };
    const clearReturn = redirect();
    expect(clearReturn).toHaveBeenCalledTimes(1);
    expect(authRig.router.replace).toHaveBeenCalledWith("/c/ACC101");
  });

  it("waits while the account is still loading", () => {
    authRig.account.value = { emailVerified: true };
    authRig.account.isPending = true;
    const clearReturn = redirect();
    expect(clearReturn).not.toHaveBeenCalled();
    expect(authRig.router.replace).not.toHaveBeenCalled();
  });

  it("does nothing when nobody is signed in", () => {
    const clearReturn = redirect();
    expect(clearReturn).not.toHaveBeenCalled();
    expect(authRig.router.replace).not.toHaveBeenCalled();
  });
});
