// @vitest-environment jsdom
/* eslint-disable @next/next/no-html-link-for-pages -- the layout is tested on plain anchors: that is what a `Link` renders */
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutDocument, useCheckoutDocument } from "./checkout-document";

const assign = vi.fn();
const reload = vi.fn();
/* jsdom's own origin: a link's `href` resolves against it. */
const ORIGIN = new URL(document.baseURI).origin;
let loaded: string | undefined;

beforeEach(() => {
  loaded = undefined;
  assign.mockReset();
  reload.mockReset();
  vi.stubGlobal("performance", { getEntriesByType: () => (loaded ? [{ name: loaded }] : []) });
  Object.defineProperty(window, "location", { configurable: true, value: { href: `${ORIGIN}/checkout?plan=lite`, origin: ORIGIN, assign, reload } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useCheckoutDocument", () => {
  it.each([`${ORIGIN}/checkout?plan=lite`, `${ORIGIN}/en/checkout/result?payment=x`])("is ready for a document that was loaded as a payment page: %s", (url) => {
    loaded = url;
    expect(renderHook(() => useCheckoutDocument()).result.current).toBe("ready");
    expect(reload).not.toHaveBeenCalled();
  });

  it("is ready where the browser keeps no record (the tests, old browsers)", () => {
    expect(renderHook(() => useCheckoutDocument()).result.current).toBe("ready");
  });

  it.each([`${ORIGIN}/plans?course=cs101`, `${ORIGIN}/join`, `${ORIGIN}/`])("reloads, and never says ready, for a payment page reached from %s without a reload", (url) => {
    loaded = url;
    expect(renderHook(() => useCheckoutDocument()).result.current).toBe("checking");
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("CheckoutDocument leaving", () => {
  const page = () => render(
    <CheckoutDocument>
      <a href="/c/cs101">course</a>
      <a href="/en/home">home</a>
      <a href="/checkout?plan=lite">same page</a>
      <a href="/checkout/result?payment=x">result</a>
      <a href="https://moyasar.com/?ref=x">moyasar</a>
      <a href="/faq" target="_blank">new tab</a>
      <a href="/files/a.pdf" download>download</a>
    </CheckoutDocument>,
  );

  it.each([["course", `${ORIGIN}/c/cs101`], ["home", `${ORIGIN}/en/home`]])("loads %s as a whole page, so the strict policy does not follow the student", async (name, url) => {
    const user = userEvent.setup();
    page();
    await user.click(screen.getByRole("link", { name }));
    expect(assign).toHaveBeenCalledWith(url);
  });

  it("keeps the router's own navigation between the payment pages", async () => {
    const user = userEvent.setup();
    page();
    for (const name of ["same page", "result"]) await user.click(screen.getByRole("link", { name }));
    expect(assign).not.toHaveBeenCalled();
  });

  it("leaves an external link, a new tab, a download and a modified click to the browser", async () => {
    const user = userEvent.setup();
    page();
    for (const name of ["moyasar", "new tab", "download"]) await user.click(screen.getByRole("link", { name }));
    await user.keyboard("{Control>}");
    await user.click(screen.getByRole("link", { name: "course" }));
    await user.keyboard("{/Control}");
    expect(assign).not.toHaveBeenCalled();
  });

  it("takes the click before React's own handler would start a soft navigation", async () => {
    const user = userEvent.setup();
    const reactHandler = vi.fn();
    render(<CheckoutDocument><a href="/c/cs101" onClick={reactHandler}>course</a></CheckoutDocument>);
    await user.click(screen.getByRole("link", { name: "course" }));
    expect(reactHandler).not.toHaveBeenCalled();
  });

  it("stops listening when the payment pages are left", async () => {
    const user = userEvent.setup();
    const view = render(<CheckoutDocument><a href="/c/cs101">course</a></CheckoutDocument>);
    const link = screen.getByRole("link", { name: "course" });
    view.rerender(<></>);
    document.body.append(link);
    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);
    expect(assign).not.toHaveBeenCalled();
  });
});
