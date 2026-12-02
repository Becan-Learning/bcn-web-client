// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import type { ChatTurn } from "@/lib/session/ask-flow";
import { AskTranscript } from "./ask-chat";

afterEach(cleanup);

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
