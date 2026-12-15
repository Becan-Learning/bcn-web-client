// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";

/* Here the real `next/dynamic`: the deferred chunk (`global-error-content`) is either pending or failed to load. */
const chunk = vi.hoisted(() => ({ mode: "pending" as "pending" | "fail", gate: Promise.withResolvers<void>() }));
vi.mock("./fonts", () => ({ ibmPlexSansArabic: { variable: "font-plex" }, elMessiri: { variable: "font-messiri" } }));
vi.mock("@/styles/globals.css", () => ({}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
const reload = vi.fn();
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  chunk.gate = Promise.withResolvers<void>();
  vi.resetModules();
  Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, pathname: "/", reload } });
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.restoreAllMocks();
  reload.mockClear();
});

async function show() {
  vi.doMock("./global-error-content", async () => {
    if (chunk.mode === "fail") throw new Error("Loading chunk 123 failed");
    await chunk.gate.promise;
    return { GlobalErrorContent: () => <p>real content</p> };
  });
  const { default: Screen } = await import("./global-error");
  await act(async () => { root = createRoot(document); root.render(<Screen error={new Error("boom")} reset={() => {}} />); });
}
const reloadButton = () => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Reload"));

describe("global error last-resort fallback", () => {
  it("shows a message and a reload button, not a blank body, while the content chunk loads", async () => {
    chunk.mode = "pending";
    await show();
    expect(document.body.textContent).not.toBe("");
    expect(document.body.textContent).toContain("Reload");
    expect(document.body.textContent).not.toContain("real content");
    act(() => reloadButton()!.click());
    expect(reload).toHaveBeenCalledOnce();
  });
  it("swaps to the real content once the chunk arrives", async () => {
    chunk.mode = "pending";
    await show();
    await act(async () => { chunk.gate.resolve(); });
    expect(document.body.textContent).toContain("real content");
    expect(reloadButton()).toBeUndefined();
  });
  it("keeps the fallback, in both languages, when the chunk fails to load, and its button reloads the page", async () => {
    chunk.mode = "fail";
    await show();
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/[؀-ۿ]/);
    expect(text).toMatch(/[A-Za-z]/);
    expect(document.querySelector("main")).not.toBeNull();
    act(() => reloadButton()!.click());
    expect(reload).toHaveBeenCalledOnce();
  });
  it("is not the shared Error message: those live in the lazy chunk", async () => {
    chunk.mode = "fail";
    await show();
    expect(document.body.textContent).not.toContain(ar.Error.title);
  });
});
