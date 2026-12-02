// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { Snapshot as PlaybackSnapshot, SessionSnapshot } from "@becan/player";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { SessionControls, isPausable, isSpeaking, type SessionActions } from "./session-controls";
import { PACE_SETTLE_MS } from "./outline-drawer";
import type { OutlineSource } from "./use-lesson-topics";

afterEach(cleanup);

const playback = (over: Partial<PlaybackSnapshot> = {}): PlaybackSnapshot => ({
  phase: "topic", topic: "t1", playing: false, loading: false,
  clip: { id: "track", ops: [], sentences: [], durationMs: 10_000 },
  positionMs: 10_000, durationMs: 10_000, sentence: null, applied: 0, checkpoint: null, greeting: null, generic: null, clipError: null, pace: "standard", error: null,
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
  retry: vi.fn(), backToCourse: vi.fn(), jump: vi.fn(async () => true), back: vi.fn(), setPace: vi.fn(), restartTopic: vi.fn(),
});

function mount(snap: SessionSnapshot, a = actions(), locale: "ar" | "en" = "ar", outline?: OutlineSource) {
  const messages = locale === "ar" ? ar : en;
  const tree = (current: SessionSnapshot) => (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <SessionControls snapshot={current} lang={locale} actions={a} outline={outline} />
    </NextIntlClientProvider>
  );
  const view = render(tree(snap));
  return { a, t: messages.Session, rerender: (next: SessionSnapshot) => view.rerender(tree(next)) };
}

const topic = (slug: string, title: string) => ({ slug, title: { ar: title, en: title }, checkpoint: false, duration_ms: {} }) as never;
const lessonOne = { format: 0, lesson: "l1", release: "R1", title: { ar: "الأول", en: "First" }, voice_key: "v", stage: "0.3.0", images: [],
  topics: [topic("a", "Alpha"), topic("b", "Beta")] } as never;
const lessonTwo = { ...(lessonOne as object), lesson: "l2", release: "R2", title: { ar: "الثاني", en: "Second" }, topics: [topic("c", "Gamma")] } as never;
/** فصل من درسين: مواضيع الدرس الثاني تُجلب عند فتح الفهرس */
const outline = (loadLesson = vi.fn(async () => lessonTwo)): OutlineSource => ({
  chapter: { format: 0, course_id: "c", chapter_id: "ch_1", lessons: [
    { slug: "l1", release: "R1", title: { ar: "الأول", en: "First" } },
    { slug: "l2", release: "R2", title: { ar: "الثاني", en: "Second" } },
  ] },
  loadLesson,
});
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

describe("Outline drawer", () => {
  const openDrawer = () => userEvent.click(screen.getByRole("button", { name: ar.Session.outline }));

  it("offers no outline without a Chapter outline, and none once the Session has ended", () => {
    mount(inLesson());
    expect(screen.queryByRole("button", { name: ar.Session.outline })).toBeNull();
    cleanup();
    mount(inLesson({ ended: "idle" }), actions(), "ar", outline());
    expect(screen.queryByRole("button", { name: ar.Session.outline })).toBeNull();
    cleanup();
    mount(inLesson({ phase: "time-up" }), actions(), "ar", outline());
    expect(screen.queryByRole("button", { name: ar.Session.outline })).toBeNull();
  });

  it("lists every Lesson with its Topics: the current Lesson's from the snapshot, the others fetched on opening", async () => {
    const loadLesson = vi.fn(async () => lessonTwo);
    mount(inLesson(), actions(), "en", outline(loadLesson));
    expect(loadLesson).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    const dialog = screen.getByRole("dialog", { name: en.Session.outlineTitle });
    expect(await within(dialog).findByRole("button", { name: "Gamma" })).toBeTruthy();
    expect(loadLesson).toHaveBeenCalledOnce();
    expect(vi.mocked(loadLesson).mock.calls[0]).toEqual([expect.objectContaining({ slug: "l2", release: "R2" })]);
    expect(within(dialog).getByRole("button", { name: "Alpha" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Beta" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Start lesson: First" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Start lesson: Second" })).toBeTruthy();
    /* الموضع الحالي معلَّم لقارئ الشاشة */
    expect(within(dialog).getByRole("button", { name: "Alpha" }).getAttribute("aria-current")).toBe("true");
    expect(within(dialog).getByRole("button", { name: "Beta" }).hasAttribute("aria-current")).toBe(false);
  });

  it("fetches the other Lessons once, however often the drawer opens", async () => {
    const loadLesson = vi.fn(async () => lessonTwo);
    mount(inLesson(), actions(), "en", outline(loadLesson));
    for (let i = 0; i < 2; i++) {
      await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
      await screen.findByRole("button", { name: "Gamma" });
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    expect(loadLesson).toHaveBeenCalledOnce();
  });

  it("shows Lesson and Topic titles in the Session's language and sets their direction", async () => {
    mount(inLesson(), actions(), "ar", outline());
    await openDrawer();
    const title = await screen.findByText("الثاني");
    expect(title.getAttribute("lang")).toBe("ar");
    expect(title.getAttribute("dir")).toBe("rtl");
  });

  it("jumps to a Topic's start, with no intro, and closes the drawer", async () => {
    const { a } = mount(inLesson(), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    await userEvent.click(await screen.findByRole("button", { name: "Gamma" }));
    expect(a.jump).toHaveBeenCalledExactlyOnceWith({ lesson: "l2", topic: "c" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("jumps to a Lesson's start, which is its intro: no Topic in the jump", async () => {
    const { a } = mount(inLesson(), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    await userEvent.click(await screen.findByRole("button", { name: "Start lesson: Second" }));
    expect(a.jump).toHaveBeenCalledExactlyOnceWith({ lesson: "l2" });
  });

  it("says when a Lesson's Topics did not load and fetches them again on retry, leaving the Lesson itself jumpable", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const loadLesson = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValue(lessonTwo);
    const { a } = mount(inLesson(), actions(), "en", outline(loadLesson));
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    expect((await screen.findByRole("alert")).textContent).toBe(en.Session.topicsFailed);
    await userEvent.click(screen.getByRole("button", { name: en.Session.retry }));
    expect(await screen.findByRole("button", { name: "Gamma" })).toBeTruthy();
    expect(loadLesson).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Start lesson: Second" }));
    expect(a.jump).toHaveBeenCalledWith({ lesson: "l2" });
    consoleError.mockRestore();
  });

  it("traps focus in the drawer and gives it back to the Outline button on Escape", async () => {
    mount(inLesson(), actions(), "en", outline());
    const trigger = screen.getByRole("button", { name: en.Session.outline });
    await userEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 12; i++) {
      await userEvent.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("marks the Lesson, not a Topic, as current at a Lesson's intro", async () => {
    mount(inLesson({ phase: "intro", topic: null }), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    expect(screen.getByRole("button", { name: "Start lesson: First" }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("button", { name: "Alpha" }).hasAttribute("aria-current")).toBe(false);
  });

  it("closes the drawer if the Session fails while it is open, and does not reopen it after a retry", async () => {
    const view = mount(inLesson(), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    view.rerender(inLesson({ error: "audio failed" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    view.rerender(inLesson());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Pace", () => {
  it("lists the three Paces with the Session's Pace checked, and changes it from the drawer", async () => {
    const { a } = mount(inLesson({ pace: "standard", topicPace: "standard" }), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    const group = screen.getByRole("radiogroup", { name: en.Session.pace });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Detailed", "Standard", "Revision"]);
    expect(within(group).getByRole("radio", { name: "Standard" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText(en.Session.paceHint)).toBeTruthy();
    await userEvent.click(within(group).getByRole("radio", { name: "Revision" }));
    await waitFor(() => expect(a.setPace).toHaveBeenCalledExactlyOnceWith("revision"));
    /* لا إعادة موضوع ما دامت وتيرته هي وتيرة الجلسة، ولا إغلاق للوح عند تغيير الوتيرة */
    expect(screen.queryByRole("button", { name: en.Session.restartTopic })).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("changes the Pace by keyboard", async () => {
    const { a } = mount(inLesson({ pace: "standard", topicPace: "standard" }), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    screen.getByRole("radio", { name: "Standard" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Revision" })));
    await userEvent.keyboard(" ");
    await waitFor(() => expect(a.setPace).toHaveBeenCalledExactlyOnceWith("revision"));
  });

  it("changes the Pace once when the choice moves across the options (Radix selects on focus), with the last stop's value", async () => {
    const { a } = mount(inLesson({ pace: "standard", topicPace: "standard" }), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    await userEvent.click(screen.getByRole("radio", { name: "Detailed" }));
    await userEvent.click(screen.getByRole("radio", { name: "Revision" }));
    await userEvent.click(screen.getByRole("radio", { name: "Detailed" }));
    await userEvent.click(screen.getByRole("radio", { name: "Revision" }));
    /* الاختيار يظهر فورًا في الراديو، والجلسة لم تُغيَّر بعد */
    expect(screen.getByRole("radio", { name: "Revision" }).getAttribute("aria-checked")).toBe("true");
    expect(a.setPace).not.toHaveBeenCalled();
    await waitFor(() => expect(a.setPace).toHaveBeenCalledOnce());
    expect(a.setPace).toHaveBeenCalledWith("revision");
    await new Promise((resolve) => setTimeout(resolve, PACE_SETTLE_MS + 100));
    expect(a.setPace).toHaveBeenCalledOnce();
  });

  it("writes nothing when the choice settles back on the Session's own Pace", async () => {
    const { a } = mount(inLesson({ pace: "standard", topicPace: "standard" }), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    await userEvent.click(screen.getByRole("radio", { name: "Revision" }));
    await userEvent.click(screen.getByRole("radio", { name: "Standard" }));
    await new Promise((resolve) => setTimeout(resolve, PACE_SETTLE_MS + 100));
    expect(a.setPace).not.toHaveBeenCalled();
  });

  it("takes an unsettled choice as the decision when the drawer closes", async () => {
    const { a } = mount(inLesson({ pace: "standard", topicPace: "standard" }), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    await userEvent.click(screen.getByRole("radio", { name: "Detailed" }));
    await userEvent.keyboard("{Escape}");
    expect(a.setPace).toHaveBeenCalledExactlyOnceWith("detailed");
  });

  it("keeps 44px touch targets on the Pace options at every width", async () => {
    mount(inLesson(), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio.className).toContain("h-11");
      expect(radio.className).not.toMatch(/md:h-/);
    }
  });

  it("offers to restart the Topic only when the playing Topic's Pace differs from the Session's, in the bar and in the drawer", async () => {
    const { a } = mount(inLesson({ pace: "revision", topicPace: "standard" }), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.restartTopic }));
    expect(a.restartTopic).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: en.Session.restartTopic }));
    expect(a.restartTopic).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("offers no restart outside a Topic, or with no Topic Pace", () => {
    mount(snapshot({ pace: "revision", topicPace: null }), actions(), "en", outline());
    expect(screen.queryByRole("button", { name: en.Session.restartTopic })).toBeNull();
    cleanup();
    mount(snapshot({ pace: "revision", topicPace: "standard", topic: null }), actions(), "en", outline());
    expect(screen.queryByRole("button", { name: en.Session.restartTopic })).toBeNull();
  });
});

describe("Back to where you were", () => {
  it("shows the button only while the core offers it, and presses it through the core", async () => {
    const { a } = mount(inLesson({ back: { lesson: "l1", topic: "a" } }), actions(), "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.backToPlace }));
    expect(a.back).toHaveBeenCalledOnce();
    cleanup();
    mount(inLesson({ back: null }), actions(), "en", outline());
    expect(screen.queryByRole("button", { name: en.Session.backToPlace })).toBeNull();
  });
});

describe("A finished Chapter", () => {
  const finished = () => snapshot({ resume: { lesson: "l2", topic: "c", finished: true } });

  it("offers Choose a lesson as the main action, which opens the drawer, beside Start over", async () => {
    const { a } = mount(finished(), actions(), "en", outline());
    expect(screen.queryByRole("button", { name: en.Session.outline })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: en.Session.chooseLesson }));
    expect(await screen.findByRole("dialog", { name: en.Session.outlineTitle })).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Start lesson: First" }));
    expect(a.jump).toHaveBeenCalledWith({ lesson: "l1" });
    expect(a.startOver).not.toHaveBeenCalled();
  });

  it("keeps Start over as the one button when there is no outline to choose from", () => {
    mount(finished(), actions(), "en");
    expect(screen.queryByRole("button", { name: en.Session.chooseLesson })).toBeNull();
    expect(screen.getAllByRole("button", { name: en.Session.startLessonOver })).toHaveLength(1);
  });
});

describe("Focus when a transient button goes away", () => {
  const paused = (over: Partial<SessionSnapshot> = {}) => inLesson({ playback: playback({ playing: true, positionMs: 2000 }), ...over });

  it("moves focus to Pause when the focused Back button expires", () => {
    const view = mount(paused({ back: { lesson: "l1", topic: "a" } }), actions(), "en", outline());
    const back = screen.getByRole("button", { name: en.Session.backToPlace });
    back.focus();
    expect(document.activeElement).toBe(back);
    view.rerender(paused({ back: null }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.pause }));
  });

  it("moves focus to Pause when the focused restart button goes away as the Pace catches up", () => {
    const view = mount(paused({ pace: "revision", topicPace: "standard" }), actions(), "en", outline());
    screen.getByRole("button", { name: en.Session.restartTopic }).focus();
    view.rerender(paused({ pace: "revision", topicPace: "revision" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.pause }));
  });

  it("falls back to the Outline button when nothing can be paused, and leaves focus alone when it was elsewhere", () => {
    const view = mount(inLesson({ back: { lesson: "l1", topic: "a" } }), actions(), "en", outline());
    screen.getByRole("button", { name: en.Session.backToPlace }).focus();
    view.rerender(inLesson({ back: null }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.outline }));
    cleanup();
    const other = mount(paused({ back: { lesson: "l1", topic: "a" } }), actions(), "en", outline());
    screen.getByRole("button", { name: en.Session.outline }).focus();
    other.rerender(paused({ back: null }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.outline }));
  });
});

describe("A Jump the core refuses", () => {
  it("says so in the bar, in an alert, while the place has not changed, and clears on the next try", async () => {
    const a = actions();
    vi.mocked(a.jump).mockResolvedValueOnce(false);
    const view = mount(inLesson(), a, "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    await userEvent.click(await screen.findByRole("button", { name: "Gamma" }));
    expect((await screen.findByRole("alert")).textContent).toBe(en.Session.jumpFailed);
    /* جرّب ثانية فنجحت: تزول الرسالة */
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    await userEvent.click(await screen.findByRole("button", { name: "Gamma" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(a.jump).toHaveBeenCalledTimes(2);
    view.rerender(inLesson());
  });

  it("drops the message once the Session has moved on", async () => {
    const a = actions();
    vi.mocked(a.jump).mockResolvedValueOnce(false);
    const view = mount(inLesson(), a, "en", outline());
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    await userEvent.click(await screen.findByRole("button", { name: "Alpha" }));
    await screen.findByRole("alert");
    view.rerender(inLesson({ topic: "b" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Drawer accessibility", () => {
  it("labels the list landmark differently from the dialog, and announces the loading of Topics politely", async () => {
    let finish!: (m: never) => void;
    const loadLesson = vi.fn(() => new Promise<never>((resolve) => { finish = resolve; }));
    mount(inLesson(), actions(), "en", outline(loadLesson as never));
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    const dialog = screen.getByRole("dialog", { name: en.Session.outlineTitle });
    expect(within(dialog).getByRole("navigation", { name: en.Session.outlineList })).toBeTruthy();
    expect(en.Session.outlineList).not.toBe(en.Session.outlineTitle);
    const live = dialog.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toBe(en.Session.topicsLoading);
    finish(lessonTwo);
    await waitFor(() => expect(dialog.querySelector('[aria-live="polite"]')?.textContent).toBe(""));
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
