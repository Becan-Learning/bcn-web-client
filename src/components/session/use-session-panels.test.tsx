// @vitest-environment jsdom
import { useRef } from "react";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import type { SessionSnapshot } from "@becan/player";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AskFlow, AskState } from "@/lib/session/ask-flow";
import { inLesson, snapshot } from "@/lib/session/fixtures/snapshot-fixture";
import type { SessionActions } from "./session-controls";
import { useChatPanel, useOutlineState, useSlidesState } from "./use-session-panels";

/* The logic of the running lesson's panels (`use-session-panels.ts`): what opens and closes each panel, and where focus returns. What the whole screen shows of
   these buttons is in `session-view.test.tsx`; here are the branches themselves. */

afterEach(cleanup);

/* ————— The chat panel ————— */

const turns = (count: number) => Array.from({ length: count }, (_, i) => ({ turn: i + 1 })) as never;
const asked = (count = 0, voice: "idle" | "listening" | "getting-ready" = "idle"): AskState => ({ turns: turns(count), voice: { phase: voice } as never, blocked: null });
const chip = { page: 3 } as never;
const discussing = (over: Partial<SessionSnapshot> = {}) => inLesson({ discussion: { open: true } as never, ...over });

type ChatProps = { ask: AskState; snap: SessionSnapshot };

/** The screen as `Playing` assembles it: «اسأل» (Ask) and «وقّف» (Pause) in the bar, and the panel (with the typing box in it) while it is open */
function chatHarness({ inputDisabled = false } = {}) {
  const flow = { removeChip: vi.fn(() => true), cancelVoice: vi.fn() };
  const handle: { chat: ReturnType<typeof useChatPanel> } = {} as never;
  function Harness({ ask, snap }: ChatProps) {
    const panel = useRef<HTMLElement>(null);
    const chat = useChatPanel(flow as unknown as AskFlow, ask, snap, panel);
    handle.chat = chat;
    return (
      <>
        <button data-tool="ask" onClick={(event) => chat.toggle(event.currentTarget)}>Ask</button>
        <button data-session-pause>Pause</button>
        {chat.shown ? (
          <section ref={panel} tabIndex={-1} aria-label="chat">
            <input data-ask="input" aria-label="question" disabled={inputDisabled} />
            <button onClick={() => chat.close()}>Close</button>
          </section>
        ) : null}
      </>
    );
  }
  const view = render(<Harness ask={asked()} snap={snapshot()} />);
  return {
    flow,
    handle,
    update: (props: Partial<ChatProps>) => view.rerender(<Harness ask={props.ask ?? asked()} snap={props.snap ?? snapshot()} />),
    ask: () => view.container.querySelector<HTMLElement>('[data-tool="ask"]')!,
    pause: () => view.container.querySelector<HTMLElement>("[data-session-pause]")!,
    panel: () => screen.queryByRole("region", { name: "chat" }),
    input: () => screen.getByLabelText("question"),
  };
}

describe("useChatPanel: what opens and closes the panel", () => {
  it("opens when a question line arrives, and closes when the Chat is emptied", () => {
    const h = chatHarness();
    expect(h.panel()).toBeNull();
    h.update({ ask: asked(1) });
    expect(h.panel()).not.toBeNull();
    h.update({ ask: asked(2) });
    expect(h.panel()).not.toBeNull();
    h.update({ ask: asked(0) });
    expect(h.panel()).toBeNull();
  });

  it("opens for a tapped part of the Stage (a chip), once: the same chip does not reopen it after it is closed", () => {
    const h = chatHarness();
    h.update({ snap: snapshot({ chip }) });
    expect(h.panel()).not.toBeNull();
    act(() => h.handle.chat.close());
    expect(h.panel()).toBeNull();
    h.update({ snap: snapshot({ chip }) });
    expect(h.panel()).toBeNull();
    h.update({ snap: snapshot({ chip: { page: 4 } as never }) });
    expect(h.panel()).not.toBeNull();
  });

  it("folds when a Discussion ends, and does not fold when one begins", () => {
    const h = chatHarness();
    h.update({ ask: asked(1), snap: discussing() });
    expect(h.panel()).not.toBeNull();
    h.update({ ask: asked(1), snap: snapshot() });
    expect(h.panel()).toBeNull();
  });

  it("stays on a spoken question that is being asked, even after the panel was closed, and folds when it ends", () => {
    const h = chatHarness();
    h.update({ ask: asked(0, "listening") });
    expect(h.panel()).not.toBeNull();
    expect(h.handle.chat.voiceBusy).toBe(true);
    h.update({ ask: asked(0, "getting-ready") });
    expect(h.panel()).not.toBeNull();
    h.update({ ask: asked(0, "idle") });
    expect(h.panel()).toBeNull();
  });

  it("asks for the slides over the chat (wide) until the next opening, and not while a spoken question is on", () => {
    const h = chatHarness();
    h.update({ ask: asked(1) });
    act(() => h.handle.chat.showSlides());
    expect(h.handle.chat.slidesFirst).toBe(true);
    act(() => h.handle.chat.expand());
    expect(h.handle.chat.slidesFirst).toBe(false);
    act(() => h.handle.chat.showSlides());
    h.update({ ask: asked(2) });
    expect(h.handle.chat.slidesFirst).toBe(false);
    act(() => h.handle.chat.showSlides());
    h.update({ ask: asked(2, "listening") });
    expect(h.handle.chat.slidesFirst).toBe(false);
  });

  it("drops the removable chip and cancels an open spoken question when the student closes the panel by hand", () => {
    const h = chatHarness();
    h.update({ ask: asked(0, "listening"), snap: snapshot({ chip }) });
    act(() => h.handle.chat.close());
    expect(h.flow.removeChip).toHaveBeenCalledOnce();
    expect(h.flow.cancelVoice).toHaveBeenCalledOnce();
  });

  it("does not touch the chip or the voice when the panel folds by itself", () => {
    const h = chatHarness();
    h.update({ ask: asked(1), snap: discussing() });
    h.update({ ask: asked(1), snap: snapshot() });
    expect(h.flow.removeChip).not.toHaveBeenCalled();
    expect(h.flow.cancelVoice).not.toHaveBeenCalled();
  });
});

describe("useChatPanel: where focus goes", () => {
  it("opens from Ask with focus in the text box, and with focus on the panel when the box is disabled (at the cap)", () => {
    const h = chatHarness();
    act(() => h.ask().click());
    expect(document.activeElement).toBe(h.input());
    cleanup();
    const capped = chatHarness({ inputDisabled: true });
    act(() => capped.ask().click());
    expect(document.activeElement).toBe(capped.panel());
  });

  it("does not move focus when the panel opens by itself", () => {
    const h = chatHarness();
    h.pause().focus();
    h.update({ ask: asked(1) });
    expect(document.activeElement).toBe(h.pause());
  });

  it("returns focus to whoever opened the panel when it is closed by hand", () => {
    const h = chatHarness();
    act(() => h.ask().click());
    act(() => h.handle.chat.close());
    expect(h.panel()).toBeNull();
    expect(document.activeElement).toBe(h.ask());
  });

  it("closes from Ask pressed again and returns focus to it", () => {
    const h = chatHarness();
    act(() => h.ask().click());
    act(() => h.ask().click());
    expect(h.panel()).toBeNull();
    expect(document.activeElement).toBe(h.ask());
  });

  it("falls back to Ask when the panel opened by itself (no opener), and to Pause when Ask is not available", () => {
    const h = chatHarness();
    h.update({ ask: asked(1) });
    act(() => h.handle.chat.close());
    expect(document.activeElement).toBe(h.ask());
    h.update({ ask: asked(2) });
    (h.ask() as HTMLButtonElement).disabled = true;
    act(() => h.handle.chat.close());
    expect(document.activeElement).toBe(h.pause());
  });

  it("falls back to Ask when the opener left the page", () => {
    const h = chatHarness();
    const stale = document.body.appendChild(document.createElement("button"));
    act(() => h.handle.chat.toggle(stale));
    stale.remove();
    act(() => h.handle.chat.close());
    expect(document.activeElement).toBe(h.ask());
  });

  it("goes on from Continue in the panel with focus on Ask when it ends the Discussion and folds the panel", () => {
    const h = chatHarness();
    h.update({ ask: asked(1), snap: discussing() });
    act(() => h.handle.chat.continued());
    h.update({ ask: asked(1), snap: snapshot() });
    expect(h.panel()).toBeNull();
    expect(document.activeElement).toBe(h.ask());
  });

  it("ignores Continue when there is no Discussion to end, or a spoken question keeps the panel open", () => {
    const h = chatHarness();
    h.update({ ask: asked(1) });
    act(() => h.handle.chat.continued());
    h.update({ ask: asked(0) });
    expect(document.activeElement).toBe(document.body);
    h.update({ ask: asked(0, "listening"), snap: discussing() });
    act(() => h.handle.chat.continued());
    h.update({ ask: asked(0, "idle"), snap: discussing() });
    expect(document.activeElement).toBe(document.body);
  });

  it("hands focus to Ask when the panel folds by itself with focus inside it, and to Pause when Ask is not available", () => {
    const h = chatHarness();
    h.update({ ask: asked(1), snap: discussing() });
    h.input().focus();
    h.update({ ask: asked(1), snap: snapshot() });
    expect(h.panel()).toBeNull();
    expect(document.activeElement).toBe(h.ask());

    h.update({ ask: asked(2), snap: discussing() });
    h.input().focus();
    (h.ask() as HTMLButtonElement).disabled = true;
    h.update({ ask: asked(0), snap: snapshot() });
    expect(h.panel()).toBeNull();
    expect(document.activeElement).toBe(h.pause());
  });

  it("does not take focus when the student had already left the panel for nowhere (a click on the page) before it folds", async () => {
    const h = chatHarness();
    h.update({ ask: asked(1), snap: discussing() });
    h.input().focus();
    h.input().blur();
    await act(async () => {});
    h.update({ ask: asked(1), snap: snapshot() });
    expect(h.panel()).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it("still hands focus to Ask when the browser reports a blur as the focused box is removed, and the check runs before the fold's effect", () => {
    const h = chatHarness();
    h.update({ ask: asked(1), snap: discussing() });
    const input = h.input();
    input.focus();
    /* Chromium fires `focusout` on the element as it is removed (it is still in the page at that moment, so the event reaches the document). And when the fold comes with no event
       (the tutor's message, the timeout) the microtask runs after the removal and before the fold effect: it is captured here and run at exactly that point. */
    const remove = Element.prototype.removeChild;
    const spy = vi.spyOn(Element.prototype, "removeChild").mockImplementation(function (this: Element, child: Node) {
      if (!child.contains(input)) return remove.call(this, child);
      const checks: (() => void)[] = [];
      vi.stubGlobal("queueMicrotask", (check: () => void) => checks.push(check));
      try {
        input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      } finally {
        vi.unstubAllGlobals();
      }
      expect(checks).toHaveLength(1);
      const removed = remove.call(this, child);
      checks.forEach((check) => check());
      return removed;
    } as typeof remove);
    try {
      h.update({ ask: asked(1), snap: snapshot() });
    } finally {
      spy.mockRestore();
    }
    expect(h.panel()).toBeNull();
    expect(document.activeElement).toBe(h.ask());
  });

  it("still hands focus to Ask when the focused control was disabled under the student (Send after sending, the box at the cap)", async () => {
    const h = chatHarness();
    h.update({ ask: asked(1), snap: discussing() });
    const input = h.input() as HTMLInputElement;
    input.focus();
    /* The browser fires `focusout` on an element disabled while focused, and the element stays in the page with focus on `body`. jsdom does not,
       so the same state is composed: `focusout` and focus on `body`, with the element disabled when checked */
    input.blur();
    input.disabled = true;
    expect(document.activeElement).toBe(document.body);
    await act(async () => {});
    h.update({ ask: asked(1), snap: snapshot() });
    expect(h.panel()).toBeNull();
    expect(document.activeElement).toBe(h.ask());
  });

  it("forgets a panel that had focus once the student moves on: the next fold leaves focus alone", () => {
    const h = chatHarness();
    h.update({ ask: asked(1), snap: discussing() });
    h.input().focus();
    const elsewhere = document.body.appendChild(document.createElement("button"));
    elsewhere.focus();
    h.update({ ask: asked(1), snap: snapshot() });
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it("leaves focus where it is when the panel folds by itself and focus was elsewhere", () => {
    const h = chatHarness();
    h.update({ ask: asked(1), snap: discussing() });
    h.pause().focus();
    h.update({ ask: asked(1), snap: snapshot() });
    expect(h.panel()).toBeNull();
    expect(document.activeElement).toBe(h.pause());
  });
});

/* ————— The slides ————— */

const source = { jsonOrigin: "/cdn", courseSlug: "calc", chapterNo: 2 };
const onPage = (page: number, extra: Partial<SessionSnapshot> = {}) => inLesson({ slide: { file: "deck.pdf", page }, ...extra });

describe("useSlidesState", () => {
  it("starts open with the source page the core reports, at the chapter's source folder", () => {
    const { result } = renderHook(() => useSlidesState(onPage(3), source, false));
    expect(result.current.open).toBe(true);
    expect(result.current.shown).toBe(true);
    expect(result.current.slide).toEqual({ file: "deck.pdf", page: 3 });
    expect(result.current.url).toBe("/cdn/courses/calc/ch_2/base/sources/deck.pdf");
  });

  it("has no URL before the core reports a page", () => {
    const { result } = renderHook(() => useSlidesState(null, source, false));
    expect(result.current.slide).toBeNull();
    expect(result.current.url).toBeNull();
  });

  it("keeps the previous page while the core is loading and reports none, but follows a real change to none", () => {
    const view = renderHook(({ snap }: { snap: SessionSnapshot }) => useSlidesState(snap, source, false), { initialProps: { snap: onPage(3) } });
    view.rerender({ snap: inLesson({ loading: true, slide: null }) });
    expect(view.result.current.slide).toEqual({ file: "deck.pdf", page: 3 });
    view.rerender({ snap: inLesson({ slide: null }) });
    expect(view.result.current.slide).toBeNull();
  });

  it("is open but not shown where there is no room for it, and shows again when there is", () => {
    const view = renderHook(({ hidden }) => useSlidesState(onPage(1), source, hidden), { initialProps: { hidden: true } });
    expect(view.result.current.open).toBe(true);
    expect(view.result.current.shown).toBe(false);
    view.rerender({ hidden: false });
    expect(view.result.current.shown).toBe(true);
  });

  it("toggles from the bar and hides from the pane, and stays hidden", () => {
    const { result } = renderHook(() => useSlidesState(onPage(1), source, false));
    act(() => result.current.toggle());
    expect(result.current.shown).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.shown).toBe(true);
    act(() => result.current.hide());
    expect(result.current.shown).toBe(false);
  });

  it("moves focus to the bar's Slides button when the pane's own hide button unmounts, and not for the bar's own toggle", () => {
    const tool = document.body.appendChild(document.createElement("button"));
    tool.dataset.tool = "slides";
    const { result } = renderHook(() => useSlidesState(onPage(1), source, false));
    act(() => result.current.toggle());
    expect(document.activeElement).toBe(document.body);
    act(() => result.current.toggle());
    act(() => result.current.hide());
    expect(document.activeElement).toBe(tool);
    tool.remove();
  });
});

/* ————— The index ————— */

const outlineActions = (jump: SessionActions["jump"] = vi.fn(async () => true)) => ({ jump, setPace: vi.fn(), restartTopic: vi.fn() }) as unknown as SessionActions;
const sessionAt = (lesson: string, topic: string) => ({ current: { snapshot: () => ({ lesson, topic }) } }) as never;

describe("useOutlineState", () => {
  const props = (over: Partial<{ shape: "compact" | "wide" | "board"; snap: SessionSnapshot | null; navigable: boolean }> = {}) => ({
    shape: "compact" as const, snap: inLesson(), navigable: true, ...over,
  });
  const render_ = (initial = props(), actions = outlineActions(), session = sessionAt("l1", "a")) =>
    renderHook((p: ReturnType<typeof props>) => useOutlineState(p.shape, p.snap, p.navigable, actions, session), { initialProps: initial });

  it("opens from a button and remembers it, and closes again from the same toggle", () => {
    const view = render_();
    const button = document.createElement("button");
    act(() => view.result.current.toggle(button));
    expect(view.result.current.open).toBe(true);
    expect(view.result.current.opener()).toBe(button);
    act(() => view.result.current.toggle(button));
    expect(view.result.current.open).toBe(false);
  });

  it("closes when the arrangement changes, since the outline has a different shape in each", () => {
    const view = render_();
    act(() => view.result.current.toggle(document.createElement("button")));
    view.rerender(props({ shape: "wide" }));
    expect(view.result.current.open).toBe(false);
  });

  it("closes when the Session stops being navigable (a connection cut, the end), once a snapshot exists", () => {
    const view = render_();
    act(() => view.result.current.toggle(document.createElement("button")));
    view.rerender(props({ navigable: false }));
    expect(view.result.current.open).toBe(false);
  });

  it("stays open with no snapshot yet even when not navigable", () => {
    const view = render_(props({ snap: null, navigable: false }));
    act(() => view.result.current.setOpen(true));
    expect(view.result.current.open).toBe(true);
  });

  it("jumps through the core's action, and says the Jump failed only while the place is the one it failed from", async () => {
    const jump = vi.fn(async () => false);
    const view = render_(props(), outlineActions(jump));
    expect(view.result.current.jumpFailed).toBe(false);
    await act(async () => view.result.current.actions.jump({ lesson: "l2", topic: "c" }));
    expect(jump).toHaveBeenCalledWith({ lesson: "l2", topic: "c" });
    expect(view.result.current.jumpFailed).toBe(true);
    view.rerender(props({ snap: inLesson({ topic: "b" }) }));
    expect(view.result.current.jumpFailed).toBe(false);
  });

  it("clears an earlier failure at the next Jump, and a successful Jump says nothing", async () => {
    const jump = vi.fn<SessionActions["jump"]>().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const view = render_(props(), outlineActions(jump));
    await act(async () => view.result.current.actions.jump({ lesson: "l1", topic: "b" }));
    expect(view.result.current.jumpFailed).toBe(true);
    await act(async () => view.result.current.actions.jump({ lesson: "l1", topic: "b" }));
    expect(view.result.current.jumpFailed).toBe(false);
  });
});

