// @vitest-environment jsdom
import { useRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { hasSeenTour, markTourSeen, tourKey } from "@/lib/session/tour";
import { SessionTour } from "./session-tour";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

/** The screen with its anchors: the single «اسأل» (Ask) button, a stage, and a pause button (the last is dropped with `pause={false}`) */
function Screen({ accountId = "acc1", ready = true, pause = true, locale = "ar" }: { accountId?: string; ready?: boolean; pause?: boolean; locale?: "ar" | "en" }) {
  const root = useRef<HTMLElement>(null);
  return (
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <main ref={root}>
        <svg data-tour="stage" />
        <div data-tour="controls">
          <div data-tour="ask"><button type="button">ask</button></div>
          <input aria-label="box" />
          {pause ? <button data-tour="pause" type="button">pause</button> : null}
        </div>
      </main>
      <SessionTour accountId={accountId} ready={ready} root={root} />
    </NextIntlClientProvider>
  );
}

const tour = () => screen.queryByRole("dialog");
const t = ar.Session.tour;

describe("the first-time tour", () => {
  it("shows once: Next walks Ask, the Stage and pause, Done closes it, and a later Session does not show it again", async () => {
    const view = render(<Screen />);
    expect(tour()).not.toBeNull();
    expect(screen.getByRole("heading", { name: t.ask.title })).toBeTruthy();
    expect(screen.getByText(t.progress.replace("{number}", "1").replace("{total}", "3"))).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: t.next }));
    expect(screen.getByRole("heading", { name: t.stage.title })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: t.next }));
    expect(screen.getByRole("heading", { name: t.pause.title })).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.next })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: t.done }));
    expect(tour()).toBeNull();
    expect(hasSeenTour("acc1")).toBe(true);

    view.unmount();
    render(<Screen />);
    expect(tour()).toBeNull();
  });

  it("waits until the controls are there, and does not show to a student who has seen it", () => {
    const view = render(<Screen ready={false} />);
    expect(tour()).toBeNull();
    view.rerender(<Screen ready />);
    expect(tour()).not.toBeNull();
    cleanup();
    markTourSeen("acc1");
    render(<Screen />);
    expect(tour()).toBeNull();
  });

  it("closes on the close button and on Escape, and neither brings it back", async () => {
    const view = render(<Screen />);
    await userEvent.click(screen.getByRole("button", { name: t.close }));
    expect(tour()).toBeNull();
    view.rerender(<Screen ready={false} />);
    view.rerender(<Screen ready />);
    expect(tour()).toBeNull();

    cleanup();
    localStorage.clear();
    render(<Screen />);
    expect(tour()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(tour()).toBeNull();
  });

  it("is seen per Account: another student on the same device still gets it", () => {
    markTourSeen("acc1");
    render(<Screen accountId="acc2" />);
    expect(tour()).not.toBeNull();
    expect(localStorage.getItem(tourKey("acc2"))).toBe("1");
  });

  it("still renders and shows once in the page when storage throws", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("denied", "SecurityError"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("denied", "SecurityError"); });
    const view = render(<Screen />);
    expect(tour()).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: t.close }));
    expect(tour()).toBeNull();
    view.rerender(<Screen ready={false} />);
    view.rerender(<Screen ready />);
    expect(tour()).toBeNull();
  });

  it("moves focus into the tour, leaves clicks outside alone, and never focuses the question box", async () => {
    const onClick = vi.fn();
    render(<><Screen /><button type="button" onClick={onClick}>outside</button></>);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: t.next }));
    await userEvent.click(screen.getByRole("button", { name: "outside" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(tour()).not.toBeNull();
    expect(document.activeElement).not.toBe(screen.getByLabelText("box"));
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).not.toBe(screen.getByLabelText("box"));
  });

  it("still shows the pause step when there is no pause button yet, and speaks English with Latin numerals", async () => {
    render(<Screen pause={false} locale="en" />);
    expect(screen.getByRole("dialog", { name: en.Session.tour.ask.title })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: en.Session.tour.next }));
    await userEvent.click(screen.getByRole("button", { name: en.Session.tour.next }));
    expect(screen.getByRole("heading", { name: en.Session.tour.pause.title })).toBeTruthy();
    expect(screen.getByText("Step 3 of 3")).toBeTruthy();
  });

  it("describes the one Ask button, not two, and anchors the step to it", () => {
    render(<Screen />);
    expect(ar.Session.tour.ask.body).not.toContain("اكتب»");
    expect(en.Session.tour.ask.body).not.toContain("Type to");
    expect(screen.getByRole("heading", { name: t.ask.title })).toBeTruthy();
    expect(document.querySelector('[data-tour="ask"]')).not.toBeNull();
  });
});
