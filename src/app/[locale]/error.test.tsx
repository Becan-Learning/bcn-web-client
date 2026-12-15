// @vitest-environment jsdom
import type { ComponentProps, ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import ErrorScreen from "./error";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), calls: [] as string[] }));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh: () => { nav.calls.push("refresh"); nav.refresh(); } }),
  Link: (props: ComponentProps<"a">) => <a {...props} />,
}));
vi.mock("@/components/becan/kit", () => ({
  Section: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  PrimaryButton: ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => <button type="button" onClick={onClick}>{children}</button>,
  QuietLink: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/becan/site-chrome", () => ({
  PageShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SiteHeader: () => null,
}));

afterEach(() => { cleanup(); nav.refresh.mockClear(); nav.calls.length = 0; });

function show(digest?: string) {
  const reset = vi.fn(() => { nav.calls.push("reset"); });
  const error = Object.assign(new Error("boom"), digest ? { digest } : {});
  render(<NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC"><ErrorScreen error={error} reset={reset} /></NextIntlClientProvider>);
  return reset;
}

describe("Error screen", () => {
  it("says what happened, why and what to do", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(ar.Error.title);
    expect(screen.getByText(ar.Error.body)).toBeTruthy();
    expect(screen.getByRole("button", { name: ar.Error.retry })).toBeTruthy();
  });
  it("shows the digest only when there is one", () => {
    show("12345");
    expect(screen.getByText("12345")).toBeTruthy();
    cleanup();
    show();
    expect(screen.queryByText("12345")).toBeNull();
  });
  it("retries by asking the server for the page again, not by clearing the boundary alone", async () => {
    const reset = show();
    await userEvent.click(screen.getByRole("button", { name: ar.Error.retry }));
    expect(nav.refresh).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledOnce();
    expect(nav.calls).toEqual(["refresh", "reset"]);
  });
});
