// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRef, useState } from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import { createProgressFeed } from "@/lib/session/screen-snapshot";
import { SessionLayout } from "./session-layout";
import type { SessionScreen } from "./session-screen";
import type { Arrangement } from "./use-session-layout";

/* The running session's tree by arrangement, and `useFullBoard` (full screen for the board) as the buttons and the browser drive it. The model is made by hand with no snapshot,
   so there is no outline, no bar and no slides; what is under test here is the tree and the enter and exit buttons. */

const t = en.Session;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (document as { fullscreenElement?: unknown }).fullscreenElement;
  delete (document.documentElement as { requestFullscreen?: unknown }).requestFullscreen;
  delete (document as { exitFullscreen?: unknown }).exitFullscreen;
  delete (window.screen as { orientation?: unknown }).orientation;
});

/** What is shown: the screen's arrangement from the size, and the full-screen board with the test's own state (as `Playing` does) */
function Harness({ media = "compact", chat = false, onExpanded }: { media?: Arrangement; chat?: boolean; onExpanded?: (value: boolean) => void }) {
  const [expanded, setExpanded] = useState(false);
  const arrangement = expanded ? "board" : media;
  const screenModel: SessionScreen = {
    arrangement,
    courseName: "Calculus",
    chapterNo: 3,
    snapshot: null,
    lang: "en",
    phase: "live",
    heading: { kicker: "Lesson 1 · Topic 2 of 3", title: "Accrual basis" },
    caption: "A sentence.",
    stage: { svg: document.createElementNS("http://www.w3.org/2000/svg", "svg"), handlers: {} },
    progress: createProgressFeed(),
    secondsLeft: 600,
    over: false,
    supportHint: false,
    requestExit: () => {},
    leave: () => {},
    controls: null,
    stageHint: false,
    askStatus: null,
    chat: {
      shown: chat, leftText: null, close: () => {}, continueHere: false, recording: false, onContinue: () => {}, collapsed: false, expand: () => {},
      transcript: () => <p>transcript</p>, composer: <input aria-label="composer" />,
    },
    slides: { shown: false, slide: null, url: null, explain: undefined, pages: [], hide: () => {}, showAll: () => {}, card: false },
    outline: null,
    board: { expanded, setExpanded: (value) => { setExpanded(value); onExpanded?.(value); } },
  };
  return <SessionLayout screen={screenModel} view={createRef()} chatPanel={createRef()} />;
}

function mount(props: Parameters<typeof Harness>[0] = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <Harness {...props} />
    </NextIntlClientProvider>,
  );
}

const enter = () => screen.getByRole("button", { name: t.fullBoard });

/* The order of the parts in the styles file (`session-layout.css`): the text of a rule is taken inside its selector and then inside each nested wrapper (`@variant` and `@media`),
   by matching braces. It is the first rule with the same selector that contains the first wrapper. */
const layoutCss = readFileSync(join(process.cwd(), "src/styles/session-layout.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
function inside(text: string, head: string): string | null {
  let from = 0;
  for (;;) {
    const at = text.indexOf(`${head} {`, from);
    if (at < 0) return null;
    let depth = 0;
    const open = text.indexOf("{", at);
    for (let i = open; i < text.length; i++) {
      if (text[i] === "{") depth += 1;
      else if (text[i] === "}" && --depth === 0) return text.slice(open + 1, i);
    }
    from = at + 1;
  }
}
function rule(selector: string, ...wrappers: string[]): string {
  let from = 0;
  for (;;) {
    const at = layoutCss.indexOf(`\n${selector} {`, from);
    if (at < 0) throw new Error(`No ${selector} with ${wrappers.join(" ")} in session-layout.css`);
    let block: string | null = inside(layoutCss.slice(at), `\n${selector}`);
    for (const wrapper of wrappers) block = block === null ? null : inside(block, wrapper);
    if (block !== null) return block;
    from = at + 1;
  }
}
const exitButton = () => screen.queryByRole("button", { name: t.exitFullBoard });

describe("the tree in each arrangement", () => {
  it.each(["compact", "wide"] as const)("draws the top bar with the course and one h1 for the Topic in %s", (media) => {
    mount({ media });
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Accrual basis");
  });

  it("puts the Topic heading in the top bar on a compact screen and above the Stage on a wide one", () => {
    mount({ media: "compact" });
    expect(within(screen.getByRole("banner")).getByRole("heading", { level: 1 })).toBeTruthy();
    cleanup();
    mount({ media: "wide" });
    expect(within(screen.getByRole("banner")).queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  });

  it("draws no top bar on the full-screen board, and still has the one h1", async () => {
    mount();
    await userEvent.click(enter());
    expect(screen.queryByRole("banner")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("keeps the same Stage frame element when the arrangement changes, so the Stage is not re-created", async () => {
    mount();
    const frame = document.querySelector('main [data-tour="stage"]');
    await userEvent.click(enter());
    expect(document.querySelector('main [data-tour="stage"]')).toBe(frame);
  });

  it("offers the full-board button on the Stage in the compact and wide arrangements, and not in the board itself", async () => {
    mount({ media: "wide" });
    expect(enter()).toBeTruthy();
    expect(enter().closest('[data-tour="stage"]')).not.toBeNull();
    await userEvent.click(enter());
    expect(screen.queryByRole("button", { name: t.fullBoard })).toBeNull();
  });

  it("shows the spoken sentence under the Stage, and hides it behind the chat in the full-screen board", async () => {
    mount({ chat: true });
    await userEvent.click(enter());
    const caption = screen.getByText("A sentence.");
    expect(caption.classList).toContain("session-caption");
    expect(caption.closest(".session-grid")?.hasAttribute("data-chat")).toBe(true);
    expect(rule(".session-grid[data-chat] .session-caption", "@variant board", "@media (orientation: landscape)")).toContain("display: none;");
  });

  it("marks the grid with the panels it lays out: an aside for slides or chat, and the chat itself", () => {
    mount({ media: "wide" });
    const grid = () => document.querySelector(".session-grid")!;
    expect(grid().hasAttribute("data-aside")).toBe(false);
    expect(grid().hasAttribute("data-chat")).toBe(false);
    cleanup();
    mount({ media: "wide", chat: true });
    expect(grid().hasAttribute("data-aside")).toBe(true);
    expect(grid().hasAttribute("data-chat")).toBe(true);
  });
});

/** Full screen and orientation lock as they come back from the browser, with commands the test observes */
function fullscreen(options: { grant?: boolean; reject?: boolean } = {}) {
  let element: Element | null = null;
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => element });
  const request = vi.fn(async () => {
    if (options.reject) throw new Error("denied");
    element = document.documentElement;
  });
  (document.documentElement as { requestFullscreen?: unknown }).requestFullscreen = request;
  const exit = vi.fn(async () => { element = null; });
  (document as { exitFullscreen?: unknown }).exitFullscreen = exit;
  const lock = vi.fn(async () => {});
  const unlock = vi.fn();
  Object.defineProperty(window.screen, "orientation", { configurable: true, value: { lock, unlock } });
  return { request, exit, lock, unlock, leaveByBrowser: () => { element = null; document.dispatchEvent(new Event("fullscreenchange")); } };
}

describe("the safe area in the full-screen board", () => {
  /* Safe-area insets are physical (left/right/bottom), not logical: `ps-`/`pe-` put them on the wrong side in Arabic, so both sides are padded by the larger of the two insets */
  it("pads both inline sides by the larger of the two side insets, whatever the direction, and the bottom by at least the bottom inset", async () => {
    mount();
    await userEvent.click(enter());
    expect(screen.getByRole("main").classList).toContain("session-main");
    const landscape = rule(".session-main", "@variant board", "@media (orientation: landscape)");
    expect(landscape).toContain("padding-inline: max(env(safe-area-inset-left), env(safe-area-inset-right));");
    expect(landscape).not.toMatch(/padding-inline-(start|end):[^;]*safe-area-inset-(left|right)/);
    expect(landscape).toContain("padding-bottom: max(0.75rem, env(safe-area-inset-bottom));");
    expect(landscape).not.toMatch(/padding-block|padding:/);
  });
});

describe("the full-screen board (useFullBoard)", () => {
  it("goes full screen in the press itself, hides the navigation UI, and then locks the orientation to landscape", async () => {
    const fs = fullscreen();
    mount();
    expect(exitButton()).toBeNull();
    await userEvent.click(enter());
    expect(fs.request).toHaveBeenCalledExactlyOnceWith({ navigationUI: "hide" });
    await waitFor(() => expect(fs.lock).toHaveBeenCalledExactlyOnceWith("landscape"));
    expect(exitButton()).toBeTruthy();
  });

  it("leaves with its Exit button: unlocks the orientation, leaves full screen and returns to the arrangement it came from", async () => {
    const fs = fullscreen();
    mount({ media: "wide" });
    await userEvent.click(enter());
    await waitFor(() => expect(fs.lock).toHaveBeenCalled());
    await userEvent.click(exitButton()!);
    expect(fs.unlock).toHaveBeenCalledOnce();
    expect(fs.exit).toHaveBeenCalledOnce();
    expect(exitButton()).toBeNull();
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(enter()).toBeTruthy();
  });

  it("follows the browser out of full screen (the system button or Escape) and leaves the board too", async () => {
    const fs = fullscreen();
    mount();
    await userEvent.click(enter());
    await waitFor(() => expect(fs.lock).toHaveBeenCalled());
    act(() => fs.leaveByBrowser());
    expect(exitButton()).toBeNull();
    expect(screen.getByRole("banner")).toBeTruthy();
  });

  it("does not take Escape itself while the browser has it in full screen, since the browser handles that", async () => {
    const fs = fullscreen();
    mount();
    await userEvent.click(enter());
    await waitFor(() => expect(fs.lock).toHaveBeenCalled());
    await userEvent.keyboard("{Escape}");
    expect(exitButton()).toBeTruthy();
  });

  it("fills the page without the Fullscreen API, and Escape leaves it", async () => {
    const onExpanded = vi.fn();
    mount({ onExpanded });
    await userEvent.click(enter());
    expect(exitButton()).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(exitButton()).toBeNull();
    expect(onExpanded).toHaveBeenLastCalledWith(false);
  });

  it("works on without full screen when the browser refuses it, and Escape then leaves", async () => {
    const fs = fullscreen({ reject: true });
    mount();
    await userEvent.click(enter());
    await waitFor(() => expect(fs.request).toHaveBeenCalled());
    expect(fs.lock).not.toHaveBeenCalled();
    expect(exitButton()).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(exitButton()).toBeNull();
  });

  it("asks for nothing when the page is already full screen, and leaves that full screen alone on exit", async () => {
    const fs = fullscreen();
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => document.documentElement });
    mount();
    await userEvent.click(enter());
    expect(fs.request).not.toHaveBeenCalled();
    await userEvent.click(exitButton()!);
    expect(fs.exit).not.toHaveBeenCalled();
    expect(fs.unlock).not.toHaveBeenCalled();
  });

  it("gives full screen back if the student left the board before the browser accepted the request", async () => {
    let accept!: () => void;
    const fs = fullscreen();
    let element: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => element });
    fs.request.mockImplementation(() => new Promise<void>((resolve) => { accept = () => { element = document.documentElement; resolve(); }; }));
    mount();
    await userEvent.click(enter());
    await userEvent.click(exitButton()!);
    await act(async () => { accept(); });
    await waitFor(() => expect(fs.exit).toHaveBeenCalled());
    expect(fs.lock).not.toHaveBeenCalled();
  });

  it("ignores a refused orientation lock", async () => {
    const fs = fullscreen();
    fs.lock.mockRejectedValue(new Error("not supported"));
    mount();
    await userEvent.click(enter());
    await waitFor(() => expect(fs.lock).toHaveBeenCalled());
    expect(exitButton()).toBeTruthy();
  });

  it("leaves full screen and unlocks the orientation when the student leaves the Session", async () => {
    const fs = fullscreen();
    const view = mount();
    await userEvent.click(enter());
    await waitFor(() => expect(fs.lock).toHaveBeenCalled());
    view.unmount();
    expect(fs.unlock).toHaveBeenCalledOnce();
    expect(fs.exit).toHaveBeenCalledOnce();
  });

  it("does not touch full screen it did not ask for when the Session is left", () => {
    const fs = fullscreen();
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => document.documentElement });
    mount().unmount();
    expect(fs.exit).not.toHaveBeenCalled();
    expect(fs.unlock).not.toHaveBeenCalled();
  });
  it("leaves the board and full screen even when unlocking the orientation throws", async () => {
    const fs = fullscreen();
    fs.unlock.mockImplementation(() => { throw new DOMException("not locked", "InvalidStateError"); });
    mount({ media: "wide" });
    await userEvent.click(enter());
    await waitFor(() => expect(fs.lock).toHaveBeenCalled());
    await userEvent.click(exitButton()!);
    expect(fs.unlock).toHaveBeenCalledOnce();
    expect(fs.exit).toHaveBeenCalledOnce();
    expect(exitButton()).toBeNull();
    expect(enter()).toBeTruthy();
  });

  it("does not throw out of the unmount cleanup when unlocking the orientation throws", async () => {
    const fs = fullscreen();
    fs.unlock.mockImplementation(() => { throw new DOMException("not locked", "InvalidStateError"); });
    const view = mount();
    await userEvent.click(enter());
    await waitFor(() => expect(fs.lock).toHaveBeenCalled());
    expect(() => view.unmount()).not.toThrow();
    expect(fs.exit).toHaveBeenCalledOnce();
  });
});

describe("focus when entering and leaving the full-screen board", () => {
  it("moves focus to the Exit button after the student enters with the button, and back to the full-board button after Exit", async () => {
    mount({ media: "wide" });
    await userEvent.click(enter());
    expect(document.activeElement).toBe(exitButton());
    await userEvent.click(exitButton()!);
    expect(document.activeElement).toBe(enter());
  });

  it("does the same for a keyboard student pressing Enter on each button", async () => {
    mount();
    enter().focus();
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement).toBe(exitButton());
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement).toBe(enter());
  });

  it("returns focus to the full-board button when Escape leaves the page-filling board (no Fullscreen API)", async () => {
    mount();
    await userEvent.click(enter());
    await userEvent.keyboard("{Escape}");
    expect(exitButton()).toBeNull();
    expect(document.activeElement).toBe(enter());
  });

  it("leaves focus alone when Escape leaves the board while the student is typing somewhere else", async () => {
    mount({ media: "wide" });
    await userEvent.click(enter());
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();
    await userEvent.keyboard("{Escape}");
    expect(exitButton()).toBeNull();
    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it("does not move focus when the phone is rotated into the automatic board", () => {
    const view = render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Harness media="compact" />
      </NextIntlClientProvider>,
    );
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();
    view.rerender(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Harness media="board" />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole("button", { name: t.fullBoard })).toBeNull();
    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it("does not take focus when the browser leaves full screen and the student is somewhere meaningful", async () => {
    const fs = fullscreen();
    mount();
    await userEvent.click(enter());
    await waitFor(() => expect(fs.lock).toHaveBeenCalled());
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();
    act(() => fs.leaveByBrowser());
    expect(exitButton()).toBeNull();
    expect(document.activeElement).toBe(field);
    field.remove();
  });
});
