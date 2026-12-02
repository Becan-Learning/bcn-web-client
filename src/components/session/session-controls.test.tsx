// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { Snapshot as PlaybackSnapshot, SessionSnapshot } from "@becan/player";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { SessionControls, isPausable, isSpeaking, type AskSlot, type SessionActions, type SessionTools } from "./session-controls";

/* الشريط يقرأ تفضيل تقليل الحركة: jsdom بلا `matchMedia` */
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const playback = (over: Partial<PlaybackSnapshot> = {}): PlaybackSnapshot => ({
  phase: "topic", topic: "t1", playing: false, loading: false,
  clip: { id: "track", ops: [], sentences: [], durationMs: 10_000 },
  positionMs: 10_000, durationMs: 10_000, sentence: null, applied: 0, checkpoint: null, greeting: null, generic: null, clipError: null, pace: "standard", error: null, slide: null,
  ...over,
});
const snapshot = (over: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  phase: "greeting", lesson: "l1", manifest: null, topic: null, pace: "standard", topicPace: null, resume: null, next: null, back: null,
  loading: false, playback: playback(), error: null,
  discussion: null, chip: null, liveAnswersLeft: null, secondsLeft: null, ended: null, slide: null,
  ...over,
});
const actions = (): SessionActions => ({
  start: vi.fn(), continue: vi.fn(), startOver: vi.fn(), togglePause: vi.fn(), skip: vi.fn(), answerChoice: vi.fn(), answerNumber: vi.fn(),
  retry: vi.fn(), backToCourse: vi.fn(), jump: vi.fn(async () => true), back: vi.fn(), setPace: vi.fn(), restartTopic: vi.fn(),
});

const tools = (over: Partial<SessionTools> = {}): SessionTools & { [K in "onChat" | "onSlides"]: ReturnType<typeof vi.fn> } & { onOutline: ReturnType<typeof vi.fn> } => ({
  chat: false, onChat: vi.fn(), slides: false, onSlides: vi.fn(), onOutline: vi.fn(), ...over,
}) as never;

function mount(snap: SessionSnapshot, a = actions(), locale: "ar" | "en" = "ar", tl: SessionTools = tools(), askOver: Partial<AskSlot> = {}) {
  const messages = locale === "ar" ? ar : en;
  const tree = (current: SessionSnapshot, jumpFailed = false) => (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <SessionControls snapshot={current} lang={locale} actions={a} tools={tl} jumpFailed={jumpFailed}
        ask={{ blocked: false, recording: false, status: <p role="status" />, ...askOver }} />
    </NextIntlClientProvider>
  );
  const view = render(tree(snap));
  return { a, t: messages.Session, rerender: (next: SessionSnapshot, jumpFailed = false) => view.rerender(tree(next, jumpFailed)) };
}

const topic = (slug: string, title: string) => ({ slug, title: { ar: title, en: title }, checkpoint: false, duration_ms: {} }) as never;
const lessonOne = { format: 2, lesson: "l1", release: "R1", title: { ar: "الأول", en: "First" }, voice_key: "v", stage: "0.3.0", images: [],
  topics: [topic("a", "Alpha"), topic("b", "Beta")] } as never;
const inLesson = (over: Partial<SessionSnapshot> = {}) => snapshot({ phase: "topic", lesson: "l1", manifest: lessonOne, topic: "a", ...over });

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
    expect(screen.queryByRole("group", { name: "متى تعترف إيرباص بالإيراد؟" })).toBeNull();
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

describe("the bar, one capsule", () => {
  const bar = () => screen.getByRole("group", { name: en.Session.controls });
  const capsule = () => within(bar()).getByRole("button", { name: en.Session.slides }).parentElement!.parentElement!;

  it("carries one Ask button at its start, Play or Pause after it, and Slides at its end, with no Type, Outline or End button", () => {
    mount(inLesson({ playback: playback({ playing: true, positionMs: 2000 }) }), actions(), "en");
    const names = within(bar()).getAllByRole("button").map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual([en.Session.ask.open, en.Session.pause, en.Session.slides]);
    /* الكلمة الظاهرة جزء من الاسم (WCAG 2.5.3) */
    expect(within(bar()).getByRole("button", { name: en.Session.ask.open }).textContent).toBe(en.Session.ask.open);
    expect(within(bar()).getByRole("button", { name: en.Session.ask.open }).closest("[data-tour='ask']")).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.Session.outline })).toBeNull();
    expect(screen.queryByRole("button", { name: en.Session.end })).toBeNull();
  });

  it("presses the tools: Ask and Slides say whether their panel is open", async () => {
    const tl = tools({ slides: true });
    mount(inLesson(), actions(), "en", tl);
    expect(screen.getByRole("button", { name: en.Session.slides }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: en.Session.ask.open }).getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(screen.getByRole("button", { name: en.Session.ask.open }));
    await userEvent.click(screen.getByRole("button", { name: en.Session.slides }));
    expect(tl.onChat).toHaveBeenCalledWith(screen.getByRole("button", { name: en.Session.ask.open }));
    expect(tl.onSlides).toHaveBeenCalledOnce();
  });

  it("makes Ask the one amber button only while nothing else moves the student on", () => {
    const view = mount(inLesson({ playback: playback({ playing: true, positionMs: 2000 }) }), actions(), "en");
    const amber = () => [...document.querySelectorAll(".bg-pressable")];
    expect(amber()).toHaveLength(1);
    expect(screen.getByRole("button", { name: en.Session.ask.open }).contains(amber()[0]!)).toBe(true);
    view.rerender(snapshot());
    expect(amber()).toHaveLength(1);
    expect(amber()[0]!.textContent).toBe(en.Session.begin);
  });

  it("drops every amber button in the bar while a spoken question is open, since Send your question in the panel is the one", () => {
    const view = mount(snapshot(), actions(), "en", tools(), { recording: true });
    expect(document.querySelectorAll(".bg-pressable")).toHaveLength(0);
    expect(screen.getByRole("button", { name: en.Session.begin })).toBeTruthy();
    view.rerender(inLesson({ playback: playback({ playing: true, positionMs: 2000 }) }));
    expect(document.querySelectorAll(".bg-pressable")).toHaveLength(0);
  });

  it("dims Ask where live answers are blocked but still lets it open the panel", async () => {
    const tl = tools();
    mount(inLesson(), actions(), "en", tl, { blocked: true });
    const ask = screen.getByRole("button", { name: en.Session.ask.open }) as HTMLButtonElement;
    expect(ask.disabled).toBe(false);
    expect(ask.querySelector(".opacity-45")).toBeTruthy();
    await userEvent.click(ask);
    expect(tl.onChat).toHaveBeenCalledOnce();
  });

  it("keeps the status line above the capsule", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SessionControls snapshot={inLesson()} lang="en" actions={actions()} tools={tools()}
          ask={{ blocked: false, recording: true, status: <p role="status">listening</p> }} />
      </NextIntlClientProvider>,
    );
    const status = within(bar()).getByRole("status");
    expect(status.textContent).toBe("listening");
    expect(status.compareDocumentPosition(capsule()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("puts the situational buttons inside the capsule, between Play and Slides, and the checkpoint field and hint above it", async () => {
    const a = actions();
    mount(inLesson({ back: { lesson: "l1", topic: "a" }, playback: playback({ playing: true, positionMs: 2000 }) }), a, "en");
    const names = within(capsule()).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names).toEqual([en.Session.ask.open, en.Session.pause, en.Session.backToPlace, en.Session.slides]);
    cleanup();
    const awaiting = snapshot({
      phase: "checkpoint",
      playback: playback({ phase: "checkpoint", checkpoint: { type: "number", attempt: 1, awaiting: true, disabled: [], field: { label: "x", unit: "" }, typed: [], question: "?", choices: [] } as never }),
    });
    mount(awaiting, a, "en");
    expect(capsule().contains(screen.getByRole("textbox"))).toBe(false);
    expect(capsule().contains(screen.getByRole("button", { name: en.Session.answer }))).toBe(false);
    expect(capsule().contains(screen.getByRole("button", { name: en.Session.skip }))).toBe(true);
  });

  it("lets the capsule hug its content and wrap its buttons inside it, never wider than the screen", () => {
    mount(inLesson({ back: { lesson: "l1", topic: "a" } }), actions(), "en");
    const classes = capsule().className.split(" ");
    expect(classes).toContain("max-w-full");
    expect(classes).toContain("flex-wrap");
    expect(classes).not.toContain("w-full");
  });

  it("shows the Becan face, not a button, when nothing can be paused, and dims Ask once the Session has ended", () => {
    mount(inLesson(), actions(), "en");
    expect(screen.queryByRole("button", { name: en.Session.play })).toBeNull();
    expect(screen.queryByRole("button", { name: en.Session.pause })).toBeNull();
    cleanup();
    mount(inLesson({ phase: "time-up" }), actions(), "en");
    expect((screen.getByRole("button", { name: en.Session.ask.open }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Restart at the new Pace", () => {
  it("offers to restart the Topic only when the playing Topic's Pace differs from the Session's", async () => {
    const { a } = mount(inLesson({ pace: "revision", topicPace: "standard" }), actions(), "en");
    await userEvent.click(screen.getByRole("button", { name: en.Session.restartTopic }));
    expect(a.restartTopic).toHaveBeenCalledOnce();
  });

  it("offers no restart outside a Topic, or with no Topic Pace", () => {
    mount(snapshot({ pace: "revision", topicPace: null }), actions(), "en");
    expect(screen.queryByRole("button", { name: en.Session.restartTopic })).toBeNull();
    cleanup();
    mount(snapshot({ pace: "revision", topicPace: "standard", topic: null }), actions(), "en");
    expect(screen.queryByRole("button", { name: en.Session.restartTopic })).toBeNull();
  });
});

describe("Back to where you were", () => {
  it("shows the button only while the core offers it, and presses it through the core", async () => {
    const { a } = mount(inLesson({ back: { lesson: "l1", topic: "a" } }), actions(), "en");
    await userEvent.click(screen.getByRole("button", { name: en.Session.backToPlace }));
    expect(a.back).toHaveBeenCalledOnce();
    cleanup();
    mount(inLesson({ back: null }), actions(), "en");
    expect(screen.queryByRole("button", { name: en.Session.backToPlace })).toBeNull();
  });
});

describe("A finished Chapter", () => {
  const finished = () => snapshot({ resume: { lesson: "l2", topic: "c", finished: true } });

  it("offers Choose a lesson as the main action, which opens the outline, beside Start over", async () => {
    const tl = tools();
    const { a } = mount(finished(), actions(), "en", tl);
    await userEvent.click(screen.getByRole("button", { name: en.Session.chooseLesson }));
    expect(tl.onOutline).toHaveBeenCalledWith(screen.getByRole("button", { name: en.Session.chooseLesson }));
    expect(a.startOver).not.toHaveBeenCalled();
  });

  it("keeps Start over as the one button when there is no outline to choose from", () => {
    mount(finished(), actions(), "en", tools({ onOutline: undefined }));
    expect(screen.queryByRole("button", { name: en.Session.chooseLesson })).toBeNull();
    expect(screen.getAllByRole("button", { name: en.Session.startLessonOver })).toHaveLength(1);
  });
});

describe("Focus when a transient button goes away", () => {
  const paused = (over: Partial<SessionSnapshot> = {}) => inLesson({ playback: playback({ playing: true, positionMs: 2000 }), ...over });

  it("moves focus to Pause when the focused Back button expires", () => {
    const view = mount(paused({ back: { lesson: "l1", topic: "a" } }), actions(), "en");
    const back = screen.getByRole("button", { name: en.Session.backToPlace });
    back.focus();
    expect(document.activeElement).toBe(back);
    view.rerender(paused({ back: null }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.pause }));
  });

  it("moves focus to Pause when the focused restart button goes away as the Pace catches up", () => {
    const view = mount(paused({ pace: "revision", topicPace: "standard" }), actions(), "en");
    screen.getByRole("button", { name: en.Session.restartTopic }).focus();
    view.rerender(paused({ pace: "revision", topicPace: "revision" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.pause }));
  });

  it("falls back to the Ask button when nothing can be paused, and leaves focus alone when it was elsewhere", () => {
    const view = mount(inLesson({ back: { lesson: "l1", topic: "a" } }), actions(), "en");
    screen.getByRole("button", { name: en.Session.backToPlace }).focus();
    view.rerender(inLesson({ back: null }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.ask.open }));
    cleanup();
    const other = mount(paused({ back: { lesson: "l1", topic: "a" } }), actions(), "en");
    screen.getByRole("button", { name: en.Session.slides }).focus();
    other.rerender(paused({ back: null }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.slides }));
  });
});

describe("A Jump the core refuses", () => {
  it("says so in the bar, in an alert", () => {
    const view = mount(inLesson(), actions(), "en");
    expect(screen.queryByRole("alert")).toBeNull();
    view.rerender(inLesson(), true);
    expect(screen.getByRole("alert").textContent).toBe(en.Session.jumpFailed);
  });
});

describe("a generic clip over the explanation", () => {
  const clipOver = (over: Partial<PlaybackSnapshot> = {}) =>
    inLesson({ playback: playback({ playing: false, positionMs: 3_000, generic: "pace-revision", ...over }) });

  it("counts as audio being heard: Pause, never Play, even though the held explanation is not playing", async () => {
    const { a, t } = mount(clipOver());
    expect(isSpeaking(clipOver())).toBe(true);
    expect(isPausable(clipOver())).toBe(true);
    expect(screen.queryByRole("button", { name: t.play })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: t.pause }));
    expect(a.togglePause).toHaveBeenCalledOnce();
  });

  it("is Pause even when the held explanation had run to its end, and not at all while a Checkpoint waits", () => {
    expect(isPausable(clipOver({ positionMs: 10_000 }))).toBe(true);
    const waiting = clipOver({ checkpoint: { type: "choice", attempt: 1, awaiting: true, disabled: [], field: null, typed: [], question: "?", choices: [] } as never });
    expect(isPausable(waiting)).toBe(false);
  });

  it("says Play again once the clip was cut short and the explanation stays held", () => {
    const held = inLesson({ playback: playback({ playing: false, positionMs: 3_000, generic: null }) });
    expect(isSpeaking(held)).toBe(false);
    const { t } = mount(held);
    expect(screen.getByRole("button", { name: t.play })).toBeTruthy();
  });
});
