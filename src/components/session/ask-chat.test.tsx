// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import type { ChatTurn } from "@/lib/session/ask-flow";
import { AskTranscript } from "./ask-chat";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const turn = (over: Partial<ChatTurn> = {}): ChatTurn => ({
  turn: 1, text: "ما هو الإيراد؟", spoken: false, chip: null, state: "answered", answer: null, interrupted: false,
  refusal: null, failure: null, control: null, retryable: false, ...over,
});
const render_ = (node: React.ReactNode) =>
  render(<NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC">{node}</NextIntlClientProvider>);

const answer = "الإيراد هو ما تكسبه عند تسليم الخدمة. ثم تسجّله في الدفاتر. وأخيرًا تراجعه.";

describe("the tutor's reply in the panel", () => {
  it("shows only the first sentence, clamped to two lines", () => {
    render_(<AskTranscript turns={[turn({ answer })]} lang="ar" />);
    const line = screen.getByText("الإيراد هو ما تكسبه عند تسليم الخدمة.");
    expect(line.textContent).toBe("الإيراد هو ما تكسبه عند تسليم الخدمة.");
    expect(line.className).toContain("line-clamp-2");
    expect(screen.queryByText(/ثم تسجّله/)).toBeNull();
  });

  it("keeps the screen reader's live region on the full answer", () => {
    render_(<AskTranscript turns={[turn({ answer })]} lang="ar" announce />);
    const log = screen.getByRole("log", { name: ar.Session.ask.transcript });
    expect(within(log).getByText(answer)).toBeTruthy();
  });

  it("keeps the interrupted note under the short line", () => {
    render_(<AskTranscript turns={[turn({ answer, interrupted: true })]} lang="ar" />);
    expect(screen.getByText(ar.Session.ask.interrupted)).toBeTruthy();
  });
});

describe("the transcript stays on its newest line", () => {
  /** A fake size observer: it records what is observed, and `fire` calls back the way the browser does after frame layout. */
  function observers() {
    const made: { targets: Element[]; fire: () => void; disconnected: boolean }[] = [];
    vi.stubGlobal("ResizeObserver", class {
      private entry = { targets: [] as Element[], fire: () => this.callback(), disconnected: false };
      constructor(private callback: () => void) {
        made.push(this.entry);
      }
      observe(target: Element) {
        this.entry.targets.push(target);
      }
      unobserve() {}
      disconnect() {
        this.entry.disconnected = true;
      }
    });
    return made;
  }
  /** The content height as the browser measures it, counting the reads. */
  function measured(box: HTMLElement, height: () => number) {
    const read = vi.fn(height);
    Object.defineProperty(box, "scrollHeight", { configurable: true, get: read });
    return read;
  }

  it("scrolls to the end when the list or the panel changes size, and not on a reply that changes neither", () => {
    const made = observers();
    const view = render_(<AskTranscript turns={[turn({ state: "waiting" })]} lang="ar" className="chat" />);
    const box = view.container.querySelector<HTMLElement>(".chat")!;
    const list = box.querySelector("ol")!;
    expect(made).toHaveLength(1);
    expect(made[0].targets).toEqual([list, box]);

    let height = 300;
    const read = measured(box, () => height);
    made[0].fire();
    expect(box.scrollTop).toBe(300);

    /* `answer_started` then `answer_ended`: no `scrollHeight` read on commit (it used to force a synchronous layout). */
    read.mockClear();
    view.rerender(<NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC"><AskTranscript turns={[turn({ state: "answering" })]} lang="ar" className="chat" /></NextIntlClientProvider>);
    view.rerender(<NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC"><AskTranscript turns={[turn({ answer })]} lang="ar" className="chat" /></NextIntlClientProvider>);
    expect(read).not.toHaveBeenCalled();
    expect(made).toHaveLength(1);

    height = 420;
    made[0].fire();
    expect(box.scrollTop).toBe(420);

    view.unmount();
    expect(made[0].disconnected).toBe(true);
  });

  it("does not watch the hidden live region", () => {
    const made = observers();
    render_(<AskTranscript turns={[turn({ answer })]} lang="ar" announce />);
    expect(made).toHaveLength(0);
  });
});
