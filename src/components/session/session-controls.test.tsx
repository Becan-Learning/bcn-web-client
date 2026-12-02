// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { Snapshot as PlaybackSnapshot, SessionSnapshot } from "@becan/player";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { SessionControls, isPausable, type SessionActions } from "./session-controls";

afterEach(cleanup);

const playback = (over: Partial<PlaybackSnapshot> = {}): PlaybackSnapshot => ({
  phase: "topic", topic: "t1", playing: false, loading: false,
  clip: { id: "track", ops: [], sentences: [], durationMs: 10_000 },
  positionMs: 10_000, durationMs: 10_000, sentence: null, applied: 0, checkpoint: null, greeting: null, pace: "standard", error: null,
  ...over,
});
const snapshot = (over: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  phase: "greeting", lesson: "l1", manifest: null, topic: null, pace: "standard", topicPace: null, resume: null, next: null, back: null,
  loading: false, playback: playback(), error: null,
  discussion: null, chip: null, liveAnswersLeft: null, secondsLeft: null, ended: null,
  ...over,
});
const actions = (): SessionActions => ({
  start: vi.fn(), continue: vi.fn(), startOver: vi.fn(), togglePause: vi.fn(), skip: vi.fn(), answerChoice: vi.fn(), answerNumber: vi.fn(),
  retry: vi.fn(), backToCourse: vi.fn(),
});

function mount(snap: SessionSnapshot, a = actions(), locale: "ar" | "en" = "ar") {
  const messages = locale === "ar" ? ar : en;
  render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <SessionControls snapshot={snap} lang={locale} actions={a} />
    </NextIntlClientProvider>,
  );
  return { a, t: messages.Session };
}

describe("Greeting", () => {
  it("offers Start when the student has no Resume point", async () => {
    const { a, t } = mount(snapshot());
    await userEvent.click(screen.getByRole("button", { name: t.begin }));
    expect(a.start).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: t.continueFrom })).toBeNull();
    expect(screen.queryByRole("button", { name: t.startLessonOver })).toBeNull();
  });

  it("offers Continue and Start over on a returning Session", async () => {
    const { a, t } = mount(snapshot({ resume: { lesson: "l1", topic: "t2", finished: false } }));
    await userEvent.click(screen.getByRole("button", { name: t.continueFrom }));
    await userEvent.click(screen.getByRole("button", { name: t.startLessonOver }));
    expect(a.continue).toHaveBeenCalledOnce();
    expect(a.startOver).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: t.begin })).toBeNull();
  });

  it("offers only Start over when the Chapter is finished", async () => {
    const { a, t } = mount(snapshot({ resume: { lesson: "l1", topic: "t2", finished: true } }));
    expect(screen.queryByRole("button", { name: t.continueFrom })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: t.startLessonOver }));
    expect(a.startOver).toHaveBeenCalledOnce();
  });
});

describe("Lesson and Chapter ends", () => {
  it("names the next Lesson on Continue at a Lesson end, in the Session's language", async () => {
    const { a } = mount(snapshot({
      phase: "lesson-end",
      next: { slug: "l2", release: "r", title: { ar: "الدرس الثاني", en: "Second lesson" } },
    }), actions(), "en");
    await userEvent.click(screen.getByRole("button", { name: "Next lesson: Second lesson" }));
    expect(a.continue).toHaveBeenCalledOnce();
  });

  it("sends the student back to the Course at the Chapter end, with no Continue", async () => {
    const { a, t } = mount(snapshot({ phase: "chapter-end" }));
    expect(screen.queryByRole("button", { name: t.continue })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: t.backCourse }));
    expect(a.backToCourse).toHaveBeenCalledOnce();
  });
});

describe("Pause and play", () => {
  it("pauses what is playing", async () => {
    const { a, t } = mount(snapshot({ phase: "topic", playback: playback({ playing: true, positionMs: 2000 }) }));
    await userEvent.click(screen.getByRole("button", { name: t.pause }));
    expect(a.togglePause).toHaveBeenCalledOnce();
  });

  it("offers play for a clip paused part way, and nothing once a clip has ended", () => {
    const paused = snapshot({ playback: playback({ playing: false, positionMs: 2000 }) });
    expect(isPausable(paused)).toBe(true);
    expect(isPausable(snapshot({ playback: playback({ playing: false, positionMs: 10_000 }) }))).toBe(false);
    expect(isPausable(snapshot({ playback: null }))).toBe(false);
    expect(isPausable(snapshot({ loading: true, playback: playback({ playing: true }) }))).toBe(false);
    const { t } = mount(paused);
    const play = screen.getByRole("button", { name: t.play });
    expect(play.hasAttribute("aria-pressed")).toBe(false);
  });
});

describe("Checkpoints", () => {
  const checkpoint = (over: object) => ({
    type: "choice", attempt: 1, awaiting: true, disabled: [], field: null, typed: [],
    question: "متى تعترف إيرباص بالإيراد؟",
    choices: [{ key: "a", text: "عند توقيع العقد" }, { key: "b", text: "عند الدفع" }, { key: "c", text: "عند تسليم الطائرات" }],
    ...over,
  }) as PlaybackSnapshot["checkpoint"];

  it("asks for a tap on the Stage for a choice Checkpoint, with Skip beside it", async () => {
    const { a, t } = mount(snapshot({ phase: "checkpoint", playback: playback({ phase: "checkpoint", checkpoint: checkpoint({}) }) }));
    expect(screen.getByText(t.tapAnswer)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: t.pause })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: t.skip }));
    expect(a.skip).toHaveBeenCalledOnce();
  });

  it("gives keyboard and screen-reader users a button per choice, labelled by the question, that answers through the core", async () => {
    const snap = snapshot({ phase: "checkpoint", playback: playback({ phase: "checkpoint", checkpoint: checkpoint({ disabled: ["a"] }) }) });
    const { a } = mount(snap);
    const group = screen.getByRole("group", { name: "متى تعترف إيرباص بالإيراد؟" });
    expect(group.getAttribute("lang")).toBe("ar");
    expect(group.getAttribute("dir")).toBe("rtl");
    /* مخفي بصريًا حتى يأخذ أحد أزراره التركيز */
    expect(group.parentElement?.className).toContain("sr-only");
    expect(group.parentElement?.className).toContain("focus-within:not-sr-only");
    const buttons = screen.getAllByRole("button").filter((b) => group.contains(b));
    expect(buttons.map((b) => b.textContent)).toEqual(["عند توقيع العقد", "عند الدفع", "عند تسليم الطائرات"]);
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(true);
    await userEvent.tab();
    expect(document.activeElement).toBe(buttons[1]);
    await userEvent.keyboard("{Enter}");
    expect(a.answerChoice).toHaveBeenCalledWith("b");
  });

  it("has no choice buttons for a number Checkpoint", () => {
    mount(snapshot({ phase: "checkpoint", playback: playback({ phase: "checkpoint", checkpoint: checkpoint({ type: "number", choices: [], field: { label: "x", unit: "" } }) }) }));
    expect(screen.queryByRole("group")).toBeNull();
  });

  const numberSnap = () => snapshot({
    phase: "checkpoint",
    playback: playback({
      phase: "checkpoint",
      checkpoint: checkpoint({ type: "number", choices: [], field: { label: "الإيراد في 31 يوليو", unit: "دولار" } }),
    }),
  });

  it("shows the number field under the Stage with its label and unit, and answers with Western or Arabic-Indic digits", async () => {
    const { a, t } = mount(numberSnap());
    const field = screen.getByRole("textbox", { name: /الإيراد في 31 يوليو/ });
    expect(field.getAttribute("dir")).toBe("ltr");
    expect(screen.getByText("دولار")).toBeTruthy();
    await userEvent.type(field, "٨٠٠٠");
    await userEvent.click(screen.getByRole("button", { name: t.answer }));
    expect(a.answerNumber).toHaveBeenCalledWith(8000, "٨٠٠٠");
  });

  it("does not answer with something that is not a number, and says so", async () => {
    const { a, t } = mount(numberSnap());
    await userEvent.type(screen.getByRole("textbox"), "abc");
    await userEvent.click(screen.getByRole("button", { name: t.answer }));
    expect(a.answerNumber).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(t.numberInvalid);
    expect(screen.getByRole("textbox").getAttribute("aria-invalid")).toBe("true");
  });

  it("offers Skip beside the number field", async () => {
    const { a, t } = mount(numberSnap());
    await userEvent.click(screen.getByRole("button", { name: t.skip }));
    expect(a.skip).toHaveBeenCalledOnce();
  });
});

describe("Failure", () => {
  it("replaces the controls with a retry that re-creates the Session and a way back to the Course", async () => {
    const { a, t } = mount(snapshot({ error: "audio failed" }));
    expect(screen.getByRole("alert").textContent).toBe(t.connectionFailed);
    expect(screen.queryByRole("button", { name: t.begin })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: t.backCourse }));
    expect(a.backToCourse).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: t.retry }));
    expect(a.retry).toHaveBeenCalledOnce();
  });
});
