// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { SessionSnapshot } from "@becan/player";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { createProgressFeed } from "@/lib/session/screen-snapshot";
import { checkpointView, inLesson, playback, snapshot } from "@/lib/session/snapshot.test-helper";
import { ControlsBar } from "./controls-bar";
import type { SessionActions, SessionTools } from "./session-controls";
import type { Arrangement } from "./use-session-layout";

/* The bar in every arrangement: the bottom bar of an upright phone, the dock on `wide` and `tablet`, and the column beside the Stage on `phone-landscape` and the full-screen `board`. Its model (`useSituation`) is in
   `session-controls.test.tsx`; here is what the student sees and presses in each. */

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ARRANGEMENTS: Arrangement[] = ["phone", "short-phone", "tablet", "wide", "phone-landscape", "board"];

const actions = (): SessionActions & { [K in keyof SessionActions]: ReturnType<typeof vi.fn> } =>
  ({
    start: vi.fn(), continue: vi.fn(), startOver: vi.fn(), togglePause: vi.fn(), skip: vi.fn(), answerChoice: vi.fn(), answerNumber: vi.fn(),
    retry: vi.fn(), backToCourse: vi.fn(), jump: vi.fn(async () => true), back: vi.fn(), setPace: vi.fn(), restartTopic: vi.fn(),
  }) as never;

const tools = (over: Partial<SessionTools> = {}) =>
  ({ chat: false, onChat: vi.fn(), onOutline: vi.fn(), ...over }) as SessionTools & {
    onChat: ReturnType<typeof vi.fn>;
    onOutline: ReturnType<typeof vi.fn>;
  };

type Options = {
  arrangement?: Arrangement;
  locale?: "ar" | "en";
  lang?: "ar" | "en";
  a?: ReturnType<typeof actions>;
  tl?: ReturnType<typeof tools>;
  ask?: { blocked: boolean; recording: boolean } | undefined;
  jumpFailed?: boolean;
  continueInChat?: boolean;
};

function mount(snap: SessionSnapshot, options: Options = {}) {
  const { arrangement = "phone", locale = "en", lang = locale, a = actions(), tl = tools(), jumpFailed = false, continueInChat } = options;
  const ask = "ask" in options ? options.ask : { blocked: false, recording: false };
  const messages = locale === "ar" ? ar : en;
  const progress = createProgressFeed();
  const tree = (current: SessionSnapshot, failed = jumpFailed, shape = arrangement) => (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <div dir={locale === "ar" ? "rtl" : "ltr"}>
        <ControlsBar snapshot={current} lang={lang} actions={a} tools={tl} ask={ask} phase="idle" jumpFailed={failed} arrangement={shape}
          progress={progress} continueInChat={continueInChat} />
      </div>
    </NextIntlClientProvider>
  );
  const view = render(tree(snap));
  return { a, tl, t: messages.Session, rerender: (next: SessionSnapshot, failed = jumpFailed, shape = arrangement) => view.rerender(tree(next, failed, shape)), progress };
}

const bar = () => screen.getByRole("group", { name: en.Session.controls });
const playing = (over = {}) => inLesson({ playback: playback({ playing: true, positionMs: 2_000 }), ...over });
const waiting = (over: object = {}) => snapshot({ phase: "checkpoint", playback: playback({ phase: "checkpoint", checkpoint: checkpointView(over) }) });
const amber = () => [...document.querySelectorAll(".bg-pressable")];

describe.each(ARRANGEMENTS)("the %s bar: what the student can press", (arrangement) => {
  it("offers Start when the student has no Resume point", async () => {
    const { a, t } = mount(snapshot(), { arrangement });
    await userEvent.click(screen.getByRole("button", { name: t.begin }));
    expect(a.start).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: t.continueFrom })).toBeNull();
    expect(screen.queryByRole("button", { name: t.startLessonOver })).toBeNull();
  });

  it("offers Continue and Start over on a returning session", async () => {
    const { a, t } = mount(snapshot({ resume: { lesson: "l1", topic: "t2", finished: false } }), { arrangement });
    await userEvent.click(screen.getByRole("button", { name: t.continueFrom }));
    await userEvent.click(screen.getByRole("button", { name: t.startLessonOver }));
    expect(a.continue).toHaveBeenCalledOnce();
    expect(a.startOver).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: t.begin })).toBeNull();
  });

  it("offers Choose a lesson as the main action on a finished Chapter, opening the outline from the button itself", async () => {
    const { a, tl, t } = mount(snapshot({ resume: { lesson: "l2", topic: "c", finished: true } }), { arrangement });
    expect(screen.queryByRole("button", { name: t.continueFrom })).toBeNull();
    const choose = screen.getByRole("button", { name: t.chooseLesson });
    await userEvent.click(choose);
    expect(tl.onOutline).toHaveBeenCalledWith(choose);
    expect(a.startOver).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: t.startLessonOver }));
    expect(a.startOver).toHaveBeenCalledOnce();
  });

  it("keeps Start over as the one button when there is no outline to choose from", () => {
    mount(snapshot({ resume: { lesson: "l2", topic: "c", finished: true } }), { arrangement, tl: tools({ onOutline: undefined }) });
    expect(screen.queryByRole("button", { name: en.Session.chooseLesson })).toBeNull();
    expect(screen.getAllByRole("button", { name: en.Session.startLessonOver })).toHaveLength(1);
  });

  it("names the next Lesson on Continue at a Lesson end, in the explanation language", async () => {
    const next = { slug: "l2", release: "r", title: { ar: "الدرس الثاني", en: "Second lesson" } };
    const { a } = mount(snapshot({ phase: "lesson-end", next }), { arrangement });
    await userEvent.click(screen.getByRole("button", { name: "Next lesson: Second lesson" }));
    expect(a.continue).toHaveBeenCalledOnce();
  });

  it("sends the student back to the course at the Chapter end, with no Continue", async () => {
    const { a, t } = mount(snapshot({ phase: "chapter-end" }), { arrangement });
    expect(screen.queryByRole("button", { name: t.continue })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: t.backCourse }));
    expect(a.backToCourse).toHaveBeenCalledOnce();
  });

  it("offers a restart only while the playing Topic's Pace differs from the session's", async () => {
    const view = mount(inLesson({ pace: "revision", topicPace: "standard" }), { arrangement });
    await userEvent.click(screen.getByRole("button", { name: en.Session.restartTopic }));
    expect(view.a.restartTopic).toHaveBeenCalledOnce();
    view.rerender(inLesson({ pace: "revision", topicPace: "revision" }));
    expect(screen.queryByRole("button", { name: en.Session.restartTopic })).toBeNull();
  });

  it("shows Back to where you were only while the core offers it, and presses it through the core", async () => {
    const view = mount(inLesson({ back: { lesson: "l1", topic: "a" } }), { arrangement });
    await userEvent.click(screen.getByRole("button", { name: en.Session.backToPlace }));
    expect(view.a.back).toHaveBeenCalledOnce();
    view.rerender(inLesson({ back: null }));
    expect(screen.queryByRole("button", { name: en.Session.backToPlace })).toBeNull();
  });

  it("pauses what is playing, and offers Play for a clip paused part way", async () => {
    const view = mount(playing(), { arrangement });
    await userEvent.click(screen.getByRole("button", { name: en.Session.pause }));
    expect(view.a.togglePause).toHaveBeenCalledOnce();
    view.rerender(inLesson({ playback: playback({ playing: false, positionMs: 2_000 }) }));
    const play = screen.getByRole("button", { name: en.Session.play });
    expect(play.hasAttribute("aria-pressed")).toBe(false);
  });

  it("shows the Becan face, not a button, when nothing can be paused", () => {
    mount(inLesson(), { arrangement });
    expect(screen.queryByRole("button", { name: en.Session.play })).toBeNull();
    expect(screen.queryByRole("button", { name: en.Session.pause })).toBeNull();
  });

  it("says Pause, never Play, while a generic clip plays over a held explanation, and Play once it was cut short", async () => {
    const clip = inLesson({ playback: playback({ playing: false, positionMs: 3_000, generic: "pace-revision" }) });
    const view = mount(clip, { arrangement });
    expect(screen.queryByRole("button", { name: en.Session.play })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: en.Session.pause }));
    expect(view.a.togglePause).toHaveBeenCalledOnce();
    view.rerender(inLesson({ playback: playback({ playing: false, positionMs: 3_000, generic: null }) }));
    expect(screen.getByRole("button", { name: en.Session.play })).toBeTruthy();
  });

  it("has no Pause while a Checkpoint waits", () => {
    mount(waiting(), { arrangement });
    expect(screen.queryByRole("button", { name: en.Session.pause })).toBeNull();
    expect(screen.queryByRole("button", { name: en.Session.play })).toBeNull();
  });

  it("opens Ask from the button itself, says whether its panel is open, and is dimmed but live where answers are blocked", async () => {
    const tl = tools({ chat: true });
    const view = mount(playing(), { arrangement, tl, ask: { blocked: true, recording: false } });
    const ask = screen.getByRole("button", { name: en.Session.ask.open }) as HTMLButtonElement;
    expect(ask.getAttribute("aria-pressed")).toBe("true");
    expect(ask.disabled).toBe(false);
    expect(ask.className).toContain("opacity-45");
    await userEvent.click(ask);
    expect(view.tl.onChat).toHaveBeenCalledWith(ask);
  });

  it("disables Ask once the session has ended", () => {
    mount(inLesson({ ended: "closed" }), { arrangement });
    expect((screen.getByRole("button", { name: en.Session.ask.open }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("makes Ask the one amber button only while nothing else moves the student on", () => {
    const view = mount(playing(), { arrangement });
    expect(amber()).toHaveLength(1);
    expect(screen.getByRole("button", { name: en.Session.ask.open }).matches(".bg-pressable, :has(.bg-pressable)")).toBe(true);
    view.rerender(snapshot());
    expect(amber()).toHaveLength(1);
    expect(amber()[0]!.textContent).toBe(en.Session.short.begin);
  });

  it("drops every amber button while a spoken question is open, since Send your question in the panel is the one", () => {
    const view = mount(snapshot(), { arrangement, ask: { blocked: false, recording: true } });
    expect(amber()).toHaveLength(0);
    expect(screen.getByRole("button", { name: en.Session.begin })).toBeTruthy();
    view.rerender(playing());
    expect(amber()).toHaveLength(0);
  });

  it("replaces the controls on a failure with a retry that re-creates the session and a way back to the course", async () => {
    const { a, t } = mount(snapshot({ error: "audio failed" }), { arrangement });
    expect(screen.getByRole("alert").textContent).toBe(t.connectionFailed);
    expect(screen.queryByRole("button", { name: t.begin })).toBeNull();
    expect(screen.getByRole("button", { name: t.backCourse }).textContent).toBe(t.backCourse);
    await userEvent.click(screen.getByRole("button", { name: t.backCourse }));
    expect(a.backToCourse).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: t.retry }));
    expect(a.retry).toHaveBeenCalledOnce();
  });

  it("says in an alert that the core refused a jump", () => {
    const view = mount(inLesson(), { arrangement });
    expect(screen.queryByRole("alert")).toBeNull();
    view.rerender(inLesson(), true);
    expect(screen.getByRole("alert").textContent).toBe(en.Session.jumpFailed);
  });

  it("is one named group, the tour's anchor for the bar, with Ask the tour's anchor for the question button", () => {
    mount(playing(), { arrangement });
    expect(bar().getAttribute("data-tour")).toBe("controls");
    expect(within(bar()).getByRole("button", { name: en.Session.ask.open }).closest("[data-tour='ask']")).toBeTruthy();
    expect(within(bar()).getByRole("button", { name: en.Session.pause }).getAttribute("data-tour")).toBe("pause");
  });

  it("has no pause anchor for the tour while nothing can be paused, so the tour points at the bar instead", () => {
    mount(inLesson(), { arrangement });
    expect(bar().querySelector("[data-tour='pause']")).toBeNull();
    expect(bar().getAttribute("data-tour")).toBe("controls");
  });

});

describe.each(ARRANGEMENTS)("the %s bar: the Checkpoint", (arrangement) => {
  const numberCheckpoint = () => waiting({ type: "number", choices: [], field: { label: "الإيراد في 31 يوليو", unit: "دولار" } });

  it("asks for a tap on the board for a choice, with Skip beside it and a button per choice for keyboard and screen-reader users", async () => {
    const { a, t } = mount(waiting(), { arrangement, lang: "ar" });
    const group = screen.getByRole("group", { name: "متى تعترف إيرباص بالإيراد؟" });
    expect(group.getAttribute("lang")).toBe("ar");
    expect(group.getAttribute("dir")).toBe("rtl");
    expect(screen.queryByRole("textbox")).toBeNull();
    const choices = within(group).getAllByRole("button");
    expect(choices.map((b) => b.textContent?.replace(/^[A-C]/, ""))).toEqual(["عند توقيع العقد", "عند الدفع", "عند تسليم الطائرات"]);
    await userEvent.click(choices[1]!);
    expect(a.answerChoice).toHaveBeenCalledWith("b");
    await userEvent.click(screen.getByRole("button", { name: t.skip }));
    expect(a.skip).toHaveBeenCalledOnce();
  });

  it("disables a choice already ruled out", () => {
    mount(waiting({ disabled: ["a"] }), { arrangement });
    const group = screen.getByRole("group", { name: "متى تعترف إيرباص بالإيراد؟" });
    const [first, second] = within(group).getAllByRole("button") as HTMLButtonElement[];
    expect(first!.disabled).toBe(true);
    expect(second!.disabled).toBe(false);
  });

  it("shows the number field with its label and unit instead of choices, and answers with Arabic-Indic digits", async () => {
    const { a, t } = mount(numberCheckpoint(), { arrangement });
    expect(screen.queryByRole("group", { name: "متى تعترف إيرباص بالإيراد؟" })).toBeNull();
    const field = screen.getByRole("textbox", { name: /الإيراد في 31 يوليو/ });
    expect(screen.getByText("دولار")).toBeTruthy();
    await userEvent.type(field, "٨٠٠٠");
    await userEvent.click(screen.getByRole("button", { name: t.answer }));
    expect(a.answerNumber).toHaveBeenCalledWith(8000, "٨٠٠٠");
  });

  it("offers Skip beside the number field", async () => {
    const { a, t } = mount(numberCheckpoint(), { arrangement });
    await userEvent.click(screen.getByRole("button", { name: t.skip }));
    expect(a.skip).toHaveBeenCalledOnce();
  });

  it("keeps Ask at hand while a question waits", async () => {
    const { tl } = mount(waiting(), { arrangement });
    await userEvent.click(screen.getByRole("button", { name: en.Session.ask.open }));
    expect(tl.onChat).toHaveBeenCalledOnce();
  });
});

describe("focus when a transient button goes away", () => {
  const back = { lesson: "l1", topic: "a" };
  const paused = (over: object = {}) => playing(over);

  it.each(ARRANGEMENTS)("moves focus to Pause when the focused Back button expires, in %s", (arrangement) => {
    const view = mount(paused({ back }), { arrangement });
    const button = screen.getByRole("button", { name: en.Session.backToPlace });
    button.focus();
    expect(document.activeElement).toBe(button);
    view.rerender(paused({ back: null }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.pause }));
  });

  it("moves focus to Pause when the focused restart button goes away as the Pace catches up", () => {
    const view = mount(paused({ pace: "revision", topicPace: "standard" }));
    screen.getByRole("button", { name: en.Session.restartTopic }).focus();
    view.rerender(paused({ pace: "revision", topicPace: "revision" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.pause }));
  });

  it("falls back to the Ask button when nothing can be paused", () => {
    const view = mount(inLesson({ back }));
    screen.getByRole("button", { name: en.Session.backToPlace }).focus();
    view.rerender(inLesson({ back: null }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.ask.open }));
  });

  it("leaves focus alone when it was elsewhere", () => {
    const view = mount(paused({ back }));
    screen.getByRole("button", { name: en.Session.outline }).focus();
    view.rerender(paused({ back: null }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.outline }));
  });
});

describe("the bottom bar of a phone", () => {
  const names = (root: HTMLElement) => within(root).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);

  it("puts the four slots in one order: Outline, Pace, Pause, Ask", () => {
    mount(playing());
    expect(names(bar())).toEqual([en.Session.outline, "Explanation pace: Standard", en.Session.pause, en.Session.ask.open]);
  });

  it("lays the slots in the same logical order in Arabic and English, with no fixed direction on the bar", () => {
    for (const locale of ["ar", "en"] as const) {
      const messages = locale === "ar" ? ar : en;
      mount(playing(), { locale });
      const group = screen.getByRole("group", { name: messages.Session.controls });
      const order = within(group).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
      expect(order).toEqual([
        messages.Session.outline,
        messages.Session.paceNow.replace("{pace}", messages.Session.paceOptions.standard),
        messages.Session.pause,
        messages.Session.ask.open,
      ]);
      expect(group.closest("[dir]")?.getAttribute("dir")).toBe(locale === "ar" ? "rtl" : "ltr");
      expect(group.hasAttribute("dir")).toBe(false);
      cleanup();
    }
  });

  it("lists the Session's Paces in the menu, and only those", async () => {
    mount(playing({ pace: "standard", paces: ["standard", "revision"] }));
    await userEvent.click(screen.getByRole("button", { name: /Explanation pace/ }));
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitemradio");
    expect(items.map((i) => i.textContent)).toEqual(["Standard", "Revision"]);
  });

  it("has three equal slots and no Pace slot or gap when the Session has one Pace", () => {
    mount(playing({ pace: "standard", paces: ["standard"] }));
    expect(names(bar())).toEqual([en.Session.outline, en.Session.pause, en.Session.ask.open]);
    expect(screen.queryByRole("button", { name: /Explanation pace/ })).toBeNull();
    const slots = bar().querySelector<HTMLElement>(".grid")!;
    expect(slots.className).toContain("grid-cols-3");
    expect(slots.className).not.toContain("grid-cols-4");
    expect(slots.children).toHaveLength(3);
    expect(slots.querySelector("[aria-hidden='true']:empty")).toBeNull();
  });

  it("keeps the placeholder that holds the grid when a Session of several Paces is over", () => {
    mount(inLesson({ ended: "closed" }));
    const slots = bar().querySelector<HTMLElement>(".grid")!;
    expect(slots.className).toContain("grid-cols-4");
    expect(slots.children).toHaveLength(4);
  });

  it("opens the outline from the Outline button itself, and disables it when there is no outline", async () => {
    const tl = tools();
    mount(playing(), { tl });
    const outline = screen.getByRole("button", { name: en.Session.outline });
    expect(outline.getAttribute("aria-haspopup")).toBe("dialog");
    await userEvent.click(outline);
    expect(tl.onOutline).toHaveBeenCalledWith(outline);
    cleanup();
    mount(playing(), { tl: tools({ onOutline: undefined }) });
    expect((screen.getByRole("button", { name: en.Session.outline }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("changes the Pace from the Pace slot, and has none once the session is over", async () => {
    const view = mount(playing());
    await userEvent.click(screen.getByRole("button", { name: /Explanation pace/ }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Detailed" }));
    expect(view.a.setPace).toHaveBeenCalledExactlyOnceWith("detailed");
    cleanup();
    mount(inLesson({ ended: "closed" }));
    expect(screen.queryByRole("button", { name: /Explanation pace/ })).toBeNull();
  });

  it("says the explanation status to the screen reader alone, since the marked slide and Pause show it", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <ControlsBar snapshot={playing()} lang="en" actions={actions()} tools={tools()} ask={{ blocked: false, recording: false }}
          phase="live" jumpFailed={false} arrangement="phone" progress={createProgressFeed()} />
      </NextIntlClientProvider>,
    );
    expect(within(bar()).getByText(en.Session.phase.live).closest(".sr-only")).not.toBeNull();
  });

  it("shows short labels, with the full wording as the accessible name and title", () => {
    const next = { slug: "l2", release: "r", title: { ar: "الدرس الثاني", en: "Second lesson" } };
    const cases: [SessionSnapshot, string, string][] = [
      [snapshot(), en.Session.short.begin, en.Session.begin],
      [snapshot({ resume: { lesson: "l1", topic: "t2", finished: false } }), en.Session.short.continueFrom, en.Session.continueFrom],
      [snapshot({ resume: { lesson: "l1", topic: "t2", finished: false } }), en.Session.short.startLessonOver, en.Session.startLessonOver],
      [snapshot({ resume: { lesson: "l1", topic: "t2", finished: true } }), en.Session.short.chooseLesson, en.Session.chooseLesson],
      [snapshot({ phase: "lesson-end", next }), en.Session.short.nextLesson, "Next lesson: Second lesson"],
      [snapshot({ phase: "chapter-end" }), en.Session.short.backCourse, en.Session.backCourse],
      [inLesson({ pace: "revision", topicPace: "standard" }), en.Session.short.restartTopic, en.Session.restartTopic],
      [inLesson({ back: { lesson: "l1", topic: "a" } }), en.Session.short.backToPlace, en.Session.backToPlace],
    ];
    for (const [snap, short, full] of cases) {
      mount(snap);
      const button = screen.getByRole("button", { name: full });
      expect(button.textContent).toBe(short);
      expect(button.getAttribute("title")).toBe(full);
      cleanup();
    }
    expect(ar.Session.short.begin).toBe("ابدأ");
    expect(en.Session.short.startLessonOver).toBe("Start over");
  });

  it("makes Ask the amber slot, and not another, when nothing else asks for the student's attention", () => {
    mount(playing());
    const ask = screen.getByRole("button", { name: en.Session.ask.open });
    expect(ask.className).toContain("bg-pressable");
    expect(amber()).toEqual([ask]);
  });

  describe("the answer panel", () => {
    it("takes the bar's place while a Checkpoint waits: the choices as big buttons, then Skip and Ask", () => {
      mount(waiting());
      expect(screen.getByText(en.Session.chooseAnswer)).toBeTruthy();
      expect(screen.getByText(en.Session.orTapBoard)).toBeTruthy();
      expect(screen.queryByRole("button", { name: en.Session.outline })).toBeNull();
      /* The full name, not the short one: there is room */
      expect(screen.getByRole("button", { name: en.Session.skip }).textContent).toBe(en.Session.skip);
      expect(screen.getByRole("button", { name: en.Session.ask.open })).toBeTruthy();
      const first = within(screen.getByRole("group", { name: "متى تعترف إيرباص بالإيراد؟" })).getAllByRole("button")[0]!;
      expect(first.querySelector("[aria-hidden='true']")?.textContent).toBe("A");
    });

    it("says Your answer over a number field, with no tap-the-board hint", () => {
      mount(waiting({ type: "number", choices: [], field: { label: "x", unit: "" } }));
      expect(screen.getByText(en.Session.yourAnswer)).toBeTruthy();
      expect(screen.queryByText(en.Session.orTapBoard)).toBeNull();
    });

    it("gives way to the ordinary bar once the question is answered", () => {
      const view = mount(waiting());
      view.rerender(snapshot({ phase: "checkpoint", playback: playback({ phase: "checkpoint", checkpoint: checkpointView({ awaiting: false }) }) }));
      expect(screen.queryByText(en.Session.chooseAnswer)).toBeNull();
      expect(screen.getByRole("button", { name: en.Session.outline })).toBeTruthy();
    });
  });
});

describe("the dock of a wide screen and a tablet", () => {
  const grid = () => bar().querySelector<HTMLElement>("[data-stacked]")!;

  it("puts Pace and Ask on the end, and Pause alone in the middle, with no Outline button (the rail has it)", () => {
    mount(playing(), { arrangement: "wide" });
    const names = within(bar()).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names).toEqual([en.Session.pause, "Explanation pace: Standard", en.Session.ask.open]);
    expect(screen.queryByRole("button", { name: en.Session.outline })).toBeNull();
  });

  it("has the Outline button on a tablet, which has no rail, and shows the status", () => {
    const tl = tools();
    mount(playing(), { arrangement: "tablet", tl });
    const names = within(bar()).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names).toEqual([en.Session.outline, en.Session.pause, "Explanation pace: Standard", en.Session.ask.open]);
    /* At the start, before the status, with its label under the icon */
    const outline = screen.getByRole("button", { name: en.Session.outline });
    expect(outline.textContent).toBe(en.Session.outline);
    expect(outline.compareDocumentPosition(within(bar()).getByRole("status")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar().querySelector(".sr-only [role='status']")).toBeNull();
  });

  it("has no Pace button, and nothing in its place, when the Session has one Pace", () => {
    mount(playing({ paces: ["standard"] }), { arrangement: "wide" });
    const names = within(bar()).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names).toEqual([en.Session.pause, en.Session.ask.open]);
  });

  it("lists the Session's Paces in the menu, and only those", async () => {
    mount(playing({ pace: "revision", paces: ["standard", "revision"] }), { arrangement: "wide" });
    await userEvent.click(screen.getByRole("button", { name: /Explanation pace/ }));
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitemradio");
    expect(items.map((i) => i.textContent)).toEqual(["Standard", "Revision"]);
  });

  it("says Tap your answer on the board next to the status for a choice, and has no such hint for a number", () => {
    const view = mount(waiting(), { arrangement: "wide" });
    expect(screen.getAllByText(en.Session.tapAnswer).length).toBeGreaterThan(0);
    view.rerender(waiting({ type: "number", choices: [], field: { label: "x", unit: "" } }));
    expect(screen.queryByText(en.Session.tapAnswer)).toBeNull();
  });

  /* Browser measurements as they are: a button's width is measured while it is in the page (a detached one reads 0), and the size observer reports everything it observes when called by hand,
     and does not report after `disconnect` */
  function browser(sideWidth: { value: number }) {
    const observers: { cb: () => void; live: boolean; observed: Element[] }[] = [];
    vi.stubGlobal("ResizeObserver", class {
      entry: { cb: () => void; live: boolean; observed: Element[] };
      constructor(cb: () => void) { this.entry = { cb, live: true, observed: [] }; observers.push(this.entry); }
      observe(element: Element) { this.entry.observed.push(element); }
      disconnect() { this.entry.live = false; }
    });
    const offset = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      const pill = this.tagName === "DIV" && this.firstElementChild?.tagName === "BUTTON" && this.firstElementChild.hasAttribute("aria-label") && this.className === "flex items-center";
      return pill && this.isConnected ? 90 : 0;
    });
    const client = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      /* The box of the status and the situation buttons */
      return this.closest("[data-stacked]") && this.firstElementChild?.getAttribute("role") === "status" ? sideWidth.value : 0;
    });
    return {
      /** Reports to every live observer, as the browser reports on an element it observed whose size changed or that was detached */
      fire: () => act(() => observers.filter((o) => o.live).forEach((o) => o.cb())),
      restore: () => { offset.mockRestore(); client.mockRestore(); },
    };
  }
  const two = () => snapshot({ resume: { lesson: "l1", topic: "t2", finished: false } });

  it("moves the situation buttons to a second row only when they do not fit beside the status, leaving the rest in place", () => {
    const side = { value: 150 };
    const env = browser(side);
    try {
      const view = mount(inLesson({ back: { lesson: "l1", topic: "a" } }), { arrangement: "wide" });
      expect(grid().getAttribute("data-stacked")).toBe("false");
      view.rerender(two());
      expect(grid().getAttribute("data-stacked")).toBe("true");
      const second = screen.getByRole("button", { name: en.Session.continueFrom }).closest(".row-start-2");
      expect(second?.className).toContain("col-span-3");
      side.value = 1000;
      env.fire();
      expect(grid().getAttribute("data-stacked")).toBe("false");
    } finally {
      env.restore();
    }
  });

  it("stays on two rows when the Resize observer reports again at the same width (the buttons are re-parented by stacking)", () => {
    const side = { value: 150 };
    const env = browser(side);
    try {
      const view = mount(inLesson({ back: { lesson: "l1", topic: "a" } }), { arrangement: "wide" });
      view.rerender(two());
      expect(grid().getAttribute("data-stacked")).toBe("true");
      env.fire();
      env.fire();
      expect(grid().getAttribute("data-stacked")).toBe("true");
      expect(screen.getByRole("button", { name: en.Session.continueFrom }).closest(".row-start-2")).not.toBeNull();
    } finally {
      env.restore();
    }
  });

  it("measures the buttons when the bar first mounts on a phone and the arrangement later becomes wide", () => {
    const side = { value: 150 };
    const env = browser(side);
    try {
      const view = mount(two(), { arrangement: "phone" });
      view.rerender(two(), false, "wide");
      expect(grid().getAttribute("data-stacked")).toBe("true");
      side.value = 1000;
      env.fire();
      expect(grid().getAttribute("data-stacked")).toBe("false");
    } finally {
      env.restore();
    }
  });

  it("measures the buttons when the bar comes back from the connection-failed branch", () => {
    const side = { value: 150 };
    const env = browser(side);
    try {
      const view = mount(snapshot({ resume: { lesson: "l1", topic: "t2", finished: false }, error: "audio failed" }), { arrangement: "wide" });
      view.rerender(two());
      expect(grid().getAttribute("data-stacked")).toBe("true");
    } finally {
      env.restore();
    }
  });
});

describe("the column beside the Stage of a phone on its side", () => {
  it("has the outline and the pace, then Pause and Ask, and no Slides button (it is in the other column)", () => {
    mount(playing(), { arrangement: "phone-landscape" });
    const names = within(bar()).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names).toEqual([en.Session.outline, "Explanation pace: Standard", en.Session.pause, en.Session.ask.open]);
    expect(bar().querySelector(".sr-only [role='status']")).toBeNull();
  });

  it("says what the outline and the pace are under their icons, with the current Pace's name", () => {
    const view = mount(playing(), { arrangement: "phone-landscape" });
    const label = (name: string | RegExp) => screen.getByRole("button", { name }).textContent;
    expect(label(en.Session.outline)).toBe(en.Session.outline);
    expect(label(/Explanation pace/)).toBe("Standard");
    view.rerender(playing({ pace: "revision" }));
    expect(label(/Explanation pace/)).toBe("Revision");
  });

  it("says Tap your answer on the board for a choice", () => {
    mount(waiting(), { arrangement: "phone-landscape" });
    expect(screen.getByText(en.Session.tapAnswer)).toBeTruthy();
  });
});

describe.each(ARRANGEMENTS)("the %s bar: what is never in it", (arrangement) => {
  it("has no button that shows or hides the slides, and none that goes back 10 seconds", () => {
    mount(playing(), { arrangement });
    expect(within(bar()).queryByRole("button", { name: /slides|10/i })).toBeNull();
  });
});

describe("the board bar", () => {
  it("has the status, the situation buttons, Pause and Ask, and neither the outline nor the pace", () => {
    mount(playing({ back: { lesson: "l1", topic: "a" } }), { arrangement: "board" });
    const names = within(bar()).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names).toEqual([en.Session.backToPlace, en.Session.pause, en.Session.ask.open]);
    expect(screen.queryByRole("button", { name: en.Session.outline })).toBeNull();
    expect(screen.queryByRole("button", { name: /Explanation pace/ })).toBeNull();
  });

  it("says Tap your answer on the board for a choice, since the answer is a tap on the board itself", () => {
    mount(waiting(), { arrangement: "board" });
    expect(screen.getByText(en.Session.tapAnswer)).toBeTruthy();
  });
});
