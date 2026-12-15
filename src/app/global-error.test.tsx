// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import GlobalError from "./global-error";

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh }) }));
vi.mock("./fonts", () => ({ ibmPlexSansArabic: { variable: "font-plex" }, elMessiri: { variable: "font-messiri" } }));
vi.mock("@/styles/globals.css", () => ({}));
/* `next/dynamic` carries the message module in its own chunk; the test loads it in place. */
vi.mock("next/dynamic", async () => {
  const { GlobalErrorContent: Content } = await import("./global-error-content");
  return { default: () => Content };
});
vi.mock("@/components/becan/kit", () => ({
  PrimaryButton: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => <button type="button" onClick={onClick}>{children}</button>,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
  nav.refresh.mockClear();
});

const error = (digest?: string) => Object.assign(new Error("boom"), digest ? { digest } : {});

describe("global error screen", () => {
  it("brings its own document, fonts and the shared Error message, in Arabic by default", () => {
    const html = renderToStaticMarkup(<GlobalError error={error("987")} reset={() => {}} />);
    expect(html).toMatch(/^<html lang="ar" dir="rtl" class="font-plex font-messiri /);
    expect(html).toContain("<body");
    expect(html).toContain(ar.Error.title);
    expect(html).toContain(ar.Error.body);
    expect(html).toContain(ar.Error.retry);
    expect(html).toContain("987");
    expect(html).toContain('href="/contact"');
    expect(html).toContain('href="/status"');
  });
  it("shows no digest line without a digest", () => {
    expect(renderToStaticMarkup(<GlobalError error={error()} reset={() => {}} />)).not.toContain("<span dir=\"ltr\"");
  });

  it("switches to English, left to right, under /en, once mounted", () => {
    window.history.replaceState(null, "", "/en/courses");
    act(() => { root = createRoot(document); root.render(<GlobalError error={error()} reset={() => {}} />); });
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
    expect(document.body.textContent).toContain(en.Error.title);
    expect(document.querySelector('a[href="/en/contact"]')).not.toBeNull();
  });

  it("retries by refreshing from the server and clearing the boundary", () => {
    const reset = vi.fn();
    act(() => { root = createRoot(document); root.render(<GlobalError error={error()} reset={reset} />); });
    const retry = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(ar.Error.retry));
    act(() => retry!.click());
    expect(nav.refresh).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledOnce();
  });
});
