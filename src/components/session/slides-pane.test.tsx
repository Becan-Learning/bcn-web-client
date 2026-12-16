// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import { reloadPage } from "@/lib/session/reload-page";
import { SlidesPane } from "./slides-pane";

/* The viewer's chunk is loaded when there is a page to show: when it does not load (a deploy during the Session removed it), the slides say so and offer a reload on click. */
vi.mock("./slides-pdf", () => {
  throw new Error("Loading chunk failed");
});
vi.mock("@/lib/session/reload-page", () => ({ reloadPage: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const view = { following: true, setFollowing: () => {}, large: null, setLarge: () => {}, open: false, setOpen: () => {} };

describe("the slides viewer that fails to load", () => {
  it("shows the connection-failed message with a reload button, and reloads only when the student clicks it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SlidesPane slide={{ file: "deck.pdf", page: 2 }} url="/cdn/courses/c/ch_1/base/sources/deck.pdf" place="rail" large="screen" pages={[2]} live view={view} covered={false} />
      </NextIntlClientProvider>,
    );
    expect(await screen.findByText(en.Session.connectionFailed)).toBeTruthy();
    expect(screen.queryByText(en.Session.loadingSlides)).toBeNull();
    expect(reloadPage).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: en.Session.retry }));
    expect(reloadPage).toHaveBeenCalledOnce();
  });
});
