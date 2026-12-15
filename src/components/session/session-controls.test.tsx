// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { SessionSnapshot } from "@becan/player";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { checkpointView, inLesson, playback, snapshot } from "@/lib/session/fixtures/snapshot-fixture";
import {
  AskButton,
  ChoiceButtons,
  ConnectionFailed,
  NumberAnswer,
  PaceMenu,
  PlayPause,
  asksNumber,
  numberKey,
  useSituation,
  type ControlsProps,
  type SessionActions,
  type SessionTools,
} from "./session-controls";

/* The bar's model (`useSituation`) and the parts shared by its arrangements. The bar itself in every arrangement: `controls-bar.test.tsx`. */

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const actions = (): SessionActions & { [K in keyof SessionActions]: ReturnType<typeof vi.fn> } =>
  ({
    start: vi.fn(), continue: vi.fn(), startOver: vi.fn(), togglePause: vi.fn(), skip: vi.fn(), answerChoice: vi.fn(), answerNumber: vi.fn(),
    retry: vi.fn(), backToCourse: vi.fn(), jump: vi.fn(async () => true), back: vi.fn(), setPace: vi.fn(), restartTopic: vi.fn(),
  }) as never;

const tools = (over: Partial<SessionTools> = {}) =>
  ({ chat: false, onChat: vi.fn(), slides: false, onSlides: vi.fn(), onOutline: vi.fn(), ...over }) as SessionTools & {
    onChat: ReturnType<typeof vi.fn>;
    onOutline: ReturnType<typeof vi.fn>;
  };

const ASK = { blocked: false, recording: false, status: null } as const;

function providers(locale: "ar" | "en" = "en") {
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
  return Wrapper;
}

function situationOf(snap: SessionSnapshot, over: Partial<ControlsProps> = {}, locale: "ar" | "en" = "en") {
  const a = actions();
  const tl = tools();
  const props: ControlsProps = { snapshot: snap, lang: locale, actions: a, tools: tl, ask: ASK, phase: "idle", jumpFailed: false, ...over };
  const view = renderHook((p: ControlsProps) => useSituation(p), { wrapper: providers(locale), initialProps: props });
  return { a, tl, view, get situation() { return view.result.current; } };
}
const keys = (buttons: { key: string }[]) => buttons.map((b) => b.key);
const tones = (buttons: { key: string; tone: string }[]) => Object.fromEntries(buttons.map((b) => [b.key, b.tone]));
const choiceAwaiting = () => snapshot({ phase: "checkpoint", playback: playback({ phase: "checkpoint", checkpoint: checkpointView() }) });
const numberAwaiting = () =>
  snapshot({
    phase: "checkpoint",
    playback: playback({ phase: "checkpoint", checkpoint: checkpointView({ type: "number", choices: [], field: { label: "الإيراد", unit: "دولار" } }) }),
  });

describe("useSituation: the greeting", () => {
  it("offers Start when the student has no Resume point, as the main button", () => {
    const { situation, a } = situationOf(snapshot());
    expect(keys(situation.buttons)).toEqual(["begin"]);
    expect(situation.buttons[0]).toMatchObject({ tone: "main", label: en.Session.begin, text: en.Session.short.begin });
    situation.buttons[0]!.onClick({} as never);
    expect(a.start).toHaveBeenCalledOnce();
  });

  it("offers Start over and Continue on a returning session, with Continue the main one and last", () => {
    const { situation, a } = situationOf(snapshot({ resume: { lesson: "l1", topic: "t2", finished: false } }));
    expect(keys(situation.buttons)).toEqual(["over", "continue"]);
    expect(tones(situation.buttons)).toEqual({ over: "secondary", continue: "main" });
    expect(situation.buttons[1]).toMatchObject({ label: en.Session.continueFrom, text: en.Session.short.continueFrom });
    situation.buttons[0]!.onClick({} as never);
    situation.buttons[1]!.onClick({} as never);
    expect(a.startOver).toHaveBeenCalledOnce();
    expect(a.continue).toHaveBeenCalledOnce();
  });

  it("offers Choose a lesson as the main button beside Start over when the Chapter is finished and there is an outline", () => {
    const { situation, tl } = situationOf(snapshot({ resume: { lesson: "l2", topic: "c", finished: true } }));
    expect(keys(situation.buttons)).toEqual(["over", "choose"]);
    expect(tones(situation.buttons)).toEqual({ over: "secondary", choose: "main" });
    const target = document.createElement("button");
    situation.buttons[1]!.onClick({ currentTarget: target } as never);
    expect(tl.onOutline).toHaveBeenCalledWith(target);
  });

  it("makes Start over the one main button when a finished Chapter has no outline to choose from", () => {
    const { situation } = situationOf(snapshot({ resume: { lesson: "l2", topic: "c", finished: true } }), { tools: tools({ onOutline: undefined }) });
    expect(keys(situation.buttons)).toEqual(["over"]);
    expect(situation.buttons[0]!.tone).toBe("main");
  });

  it("offers no Choose a lesson once the session has ended, since the core refuses every command", () => {
    const { situation } = situationOf(snapshot({ phase: "greeting", ended: "time_up" as never, resume: { lesson: "l2", topic: "c", finished: true } }));
    expect(keys(situation.buttons)).toEqual(["over"]);
  });
});

describe("useSituation: the ends of a lesson and the chapter", () => {
  it("names the next Lesson on the main button at a Lesson end, in the explanation language", () => {
    const next = { slug: "l2", release: "r", title: { ar: "الدرس الثاني", en: "Second lesson" } };
    const english = situationOf(snapshot({ phase: "lesson-end", next }), {}, "en").situation;
    expect(english.buttons).toHaveLength(1);
    expect(english.buttons[0]).toMatchObject({ key: "next", tone: "main", label: "Next lesson: Second lesson", text: en.Session.short.nextLesson });
    /* The interface language is English and the explanation is in Arabic: the lesson title is in the Explanation language */
    const mixed = situationOf(snapshot({ phase: "lesson-end", next }), { lang: "ar" }, "en").situation;
    expect(mixed.buttons[0]!.label).toBe("Next lesson: الدرس الثاني");
  });

  it("says plain Continue at a Lesson end that has no next Lesson, and calls continue", () => {
    const { situation, a } = situationOf(snapshot({ phase: "lesson-end", next: null }));
    expect(situation.buttons[0]).toMatchObject({ key: "next", label: en.Session.continue, text: en.Session.continue });
    situation.buttons[0]!.onClick({} as never);
    expect(a.continue).toHaveBeenCalledOnce();
  });

  it("sends the student back to the course at the Chapter end, with no Continue", () => {
    const { situation, a } = situationOf(snapshot({ phase: "chapter-end" }));
    expect(keys(situation.buttons)).toEqual(["course"]);
    expect(situation.buttons[0]).toMatchObject({ tone: "main", label: en.Session.backCourse, text: en.Session.short.backCourse });
    situation.buttons[0]!.onClick({} as never);
    expect(a.backToCourse).toHaveBeenCalledOnce();
  });
});

describe("useSituation: transient buttons", () => {
  it("offers Back while the core offers it, as a transient secondary button", () => {
    const { situation, a } = situationOf(inLesson({ back: { lesson: "l1", topic: "a" } }));
    expect(situation.buttons).toHaveLength(1);
    expect(situation.buttons[0]).toMatchObject({ key: "back", tone: "secondary", transient: true, label: en.Session.backToPlace, text: en.Session.short.backToPlace });
    situation.buttons[0]!.onClick({} as never);
    expect(a.back).toHaveBeenCalledOnce();
    expect(situationOf(inLesson({ back: null })).situation.buttons).toEqual([]);
  });

  it("offers a restart only when the playing Topic's Pace differs from the session's", () => {
    const { situation, a } = situationOf(inLesson({ pace: "revision", topicPace: "standard" }));
    expect(keys(situation.buttons)).toEqual(["restart"]);
    expect(situation.buttons[0]).toMatchObject({ tone: "secondary", transient: true, label: en.Session.restartTopic, text: en.Session.short.restartTopic });
    situation.buttons[0]!.onClick({} as never);
    expect(a.restartTopic).toHaveBeenCalledOnce();
    expect(situationOf(inLesson({ pace: "standard", topicPace: "standard" })).situation.buttons).toEqual([]);
  });

  it("lists the transient buttons before the steady ones, restart then back", () => {
    const snap = snapshot({
      resume: { lesson: "l1", topic: "t2", finished: false }, back: { lesson: "l1", topic: "a" }, topic: "a", pace: "revision", topicPace: "standard",
    });
    expect(keys(situationOf(snap).situation.buttons)).toEqual(["restart", "back", "over", "continue"]);
  });

  it("follows the snapshot: a Back button that expires is gone on the next render", () => {
    const run = situationOf(inLesson({ back: { lesson: "l1", topic: "a" } }));
    expect(keys(run.situation.buttons)).toEqual(["back"]);
    run.view.rerender({ snapshot: inLesson({ back: null }), lang: "en", actions: run.a, tools: run.tl, ask: ASK, phase: "idle", jumpFailed: false });
    expect(run.situation.buttons).toEqual([]);
  });
});

describe("useSituation: an open discussion", () => {
  const discussion = { turns: 1 } as never;

  it("offers Continue, transient and main, in the topic and the intro", () => {
    for (const phase of ["topic", "intro"] as const) {
      const { situation, a } = situationOf(inLesson({ phase, discussion }));
      expect(keys(situation.buttons)).toEqual(["go-on"]);
      expect(situation.buttons[0]).toMatchObject({ tone: "main", transient: true, label: en.Session.continue, text: en.Session.continue });
      situation.buttons[0]!.onClick({} as never);
      expect(a.continue).toHaveBeenCalledOnce();
    }
  });

  it("leaves Continue to the chat panel when it is open and has its own", () => {
    const { situation } = situationOf(inLesson({ discussion }), { continueInChat: true });
    expect(situation.buttons).toEqual([]);
  });

  it("offers Skip and Continue over a waiting Checkpoint, and no pause button", () => {
    const snap = { ...choiceAwaiting(), discussion } as SessionSnapshot;
    const { situation } = situationOf(snap);
    expect(keys(situation.buttons)).toEqual(["skip", "go-on"]);
    expect(situation.showPause).toBe(false);
  });

  it("gives Continue no part in the buttons whose own action ends the discussion", () => {
    for (const phase of ["greeting", "lesson-end", "chapter-end"] as const) {
      expect(keys(situationOf(snapshot({ phase, discussion })).situation.buttons)).not.toContain("go-on");
    }
  });

  it("answers in the main tone only when nothing else asks for Continue and no question is being spoken", () => {
    expect(situationOf(inLesson({ discussion })).situation.answerPrimary).toBe(false);
    expect(situationOf(inLesson()).situation.answerPrimary).toBe(true);
    expect(situationOf(inLesson(), { ask: { ...ASK, recording: true } }).situation.answerPrimary).toBe(false);
  });
});

describe("useSituation: the Checkpoint", () => {
  it("exposes the question while it waits for an answer, with Skip beside it", () => {
    const { situation, a } = situationOf(choiceAwaiting());
    expect(situation.checkpoint).toMatchObject({ type: "choice", awaiting: true });
    expect(keys(situation.buttons)).toEqual(["skip"]);
    expect(situation.buttons[0]).toMatchObject({ tone: "secondary", label: en.Session.skip, text: en.Session.short.skip });
    situation.buttons[0]!.onClick({} as never);
    expect(a.skip).toHaveBeenCalledOnce();
  });

  it("exposes nothing once it is answered or while the clip still plays", () => {
    const answered = snapshot({ phase: "checkpoint", playback: playback({ phase: "checkpoint", checkpoint: checkpointView({ awaiting: false }) }) });
    expect(situationOf(answered).situation.checkpoint).toBeNull();
    expect(keys(situationOf(answered).situation.buttons)).toEqual([]);
    /* A phase other than the question's does not show it, even if it stays in the snapshot */
    const other = snapshot({ phase: "topic", playback: playback({ checkpoint: checkpointView() }) });
    expect(situationOf(other).situation.checkpoint).toBeNull();
  });

  it("makes a number Checkpoint's Answer the main button, so nothing else is amber", () => {
    const number = situationOf(numberAwaiting(), { ask: ASK });
    expect(asksNumber(number.situation.checkpoint!)).toBe(true);
    expect(number.situation.askPrimary).toBe(false);
    const choice = situationOf(choiceAwaiting(), { ask: ASK });
    expect(asksNumber(choice.situation.checkpoint!)).toBe(false);
    /* a choice is answered on the board: Ask is then the amber one */
    expect(choice.situation.askPrimary).toBe(true);
  });

  it("keys the number field by attempt, so a second attempt starts with an empty field", () => {
    expect(numberKey(checkpointView({ attempt: 1 })!)).not.toBe(numberKey(checkpointView({ attempt: 2 })!));
    expect(asksNumber(checkpointView({ type: "number", field: null })!)).toBe(false);
  });
});

describe("useSituation: Ask, pause and the live flag", () => {
  it("is askable and live while the session runs with an Ask slot", () => {
    const { situation } = situationOf(inLesson());
    expect(situation).toMatchObject({ live: true, askable: true });
  });

  it("is not askable without an Ask slot", () => {
    expect(situationOf(inLesson(), { ask: undefined }).situation).toMatchObject({ live: true, askable: false, askPrimary: false });
  });

  it("is not live, nor askable, once the session ended or time is up, whatever the buttons say", () => {
    for (const snap of [inLesson({ ended: "time_up" as never }), inLesson({ phase: "time-up" })]) {
      expect(situationOf(snap).situation).toMatchObject({ live: false, askable: false, askPrimary: false });
    }
  });

  it("makes Ask the main button only when nothing else moves the student on, the panel is closed and no question is spoken", () => {
    expect(situationOf(inLesson()).situation.askPrimary).toBe(true);
    expect(situationOf(inLesson(), { tools: tools({ chat: true }) }).situation.askPrimary).toBe(false);
    expect(situationOf(inLesson(), { ask: { ...ASK, recording: true } }).situation.askPrimary).toBe(false);
    expect(situationOf(snapshot()).situation.askPrimary).toBe(false);
    expect(situationOf(inLesson({ discussion: { turns: 1 } as never })).situation.askPrimary).toBe(false);
    expect(situationOf(snapshot({ phase: "chapter-end" })).situation.askPrimary).toBe(false);
  });

  it("drops every main tone to secondary while a question is being spoken", () => {
    const run = situationOf(snapshot(), { ask: { ...ASK, recording: true } });
    expect(tones(run.situation.buttons)).toEqual({ begin: "secondary" });
    const next = situationOf(snapshot({ phase: "lesson-end" }), { ask: { ...ASK, recording: true } });
    expect(tones(next.situation.buttons)).toEqual({ next: "secondary" });
    const goOn = situationOf(inLesson({ discussion: { turns: 1 } as never }), { ask: { ...ASK, recording: true } });
    expect(tones(goOn.situation.buttons)).toEqual({ "go-on": "secondary" });
  });

  it("shows pause for audio that can be paused, speaking while it is heard, and no pause during a discussion", () => {
    const playing = situationOf(inLesson({ playback: playback({ playing: true, positionMs: 2_000 }) })).situation;
    expect(playing).toMatchObject({ showPause: true, speaking: true });
    const paused = situationOf(inLesson({ playback: playback({ playing: false, positionMs: 2_000 }) })).situation;
    expect(paused).toMatchObject({ showPause: true, speaking: false });
    const ended = situationOf(inLesson()).situation;
    expect(ended).toMatchObject({ showPause: false, speaking: false });
    const talking = situationOf(inLesson({ playback: playback({ playing: false, positionMs: 2_000 }), discussion: { turns: 1 } as never })).situation;
    expect(talking.showPause).toBe(false);
  });

  it("counts a generic clip over a held explanation as speaking", () => {
    const { situation } = situationOf(inLesson({ playback: playback({ playing: false, positionMs: 3_000, generic: "pace-revision" }) }));
    expect(situation).toMatchObject({ showPause: true, speaking: true });
  });
});

describe("PlayPause", () => {
  it("says Pause while speaking and Play otherwise, and toggles", async () => {
    const onToggle = vi.fn();
    const view = render(<PlayPause speaking onToggle={onToggle} />, { wrapper: providers() });
    const pause = screen.getByRole("button", { name: en.Session.pause });
    expect(pause.getAttribute("title")).toBe(en.Session.pause);
    expect(pause.hasAttribute("aria-pressed")).toBe(false);
    await userEvent.click(pause);
    expect(onToggle).toHaveBeenCalledOnce();
    view.rerender(<PlayPause speaking={false} onToggle={onToggle} />);
    expect(screen.getByRole("button", { name: en.Session.play })).toBeTruthy();
  });

  it("is the tour's anchor for the pause step and the focus target for transient buttons", () => {
    render(<PlayPause speaking onToggle={() => {}} />, { wrapper: providers() });
    const button = screen.getByRole("button");
    expect(button.getAttribute("data-tour")).toBe("pause");
    expect(button.hasAttribute("data-session-pause")).toBe(true);
  });
});

describe("AskButton", () => {
  const render_ = (over: { askable?: boolean; blocked?: boolean; chat?: boolean } = {}) => {
    const tl = tools({ chat: over.chat ?? false });
    const view = situationOf(inLesson(), { tools: tl, ask: { ...ASK, blocked: over.blocked ?? false } });
    render(<AskButton tools={tl} situation={{ ...view.situation, askable: over.askable ?? true }} ask={{ ...ASK, blocked: over.blocked ?? false }} className="x" icon="i" />, { wrapper: providers() });
    return tl;
  };

  it("opens the chat from the button itself, so focus can come back to it, and says whether the panel is open", async () => {
    const tl = render_({ chat: true });
    const button = screen.getByRole("button", { name: en.Session.ask.open });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.closest("[data-tour='ask']")).toBeTruthy();
    expect(button.getAttribute("data-tool")).toBe("ask");
    await userEvent.click(button);
    expect(tl.onChat).toHaveBeenCalledWith(button);
  });

  it("dims, but stays enabled, where live answers are blocked", async () => {
    const tl = render_({ blocked: true });
    const button = screen.getByRole("button", { name: en.Session.ask.open }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.className).toContain("opacity-45");
    await userEvent.click(button);
    expect(tl.onChat).toHaveBeenCalledOnce();
  });

  it("is disabled when a question cannot be understood (the session is over)", () => {
    render_({ askable: false });
    expect((screen.getByRole("button", { name: en.Session.ask.open }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("PaceMenu", () => {
  type PaceName = "detailed" | "standard" | "revision";
  const mountMenu = (pace: PaceName = "standard", locale: "ar" | "en" = "en", paces: PaceName[] = ["detailed", "standard", "revision"]) => {
    const onPace = vi.fn();
    render(
      <PaceMenu pace={pace} paces={paces} onPace={onPace} className="trigger">
        {(name) => <span>{name}</span>}
      </PaceMenu>,
      { wrapper: providers(locale) },
    );
    return onPace;
  };

  it("names the current Pace on its button and opens a menu of the three Paces with it checked", async () => {
    mountMenu("standard");
    const trigger = screen.getByRole("button", { name: "Explanation pace: Standard" });
    expect(trigger.getAttribute("title")).toBe(en.Session.pace);
    expect(trigger.textContent).toBe("Standard");
    await userEvent.click(trigger);
    const menu = await screen.findByRole("menu");
    const items = within(menu).getAllByRole("menuitemradio");
    expect(items.map((i) => i.textContent)).toEqual(["Detailed", "Standard", "Revision"]);
    expect(items.map((i) => i.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
    expect(within(menu).getByText(en.Session.paceHint)).toBeTruthy();
  });

  it("lists the Session's Paces only, in the order it gives them", async () => {
    mountMenu("standard", "en", ["standard", "revision"]);
    await userEvent.click(screen.getByRole("button", { name: "Explanation pace: Standard" }));
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitemradio");
    expect(items.map((i) => i.textContent)).toEqual(["Standard", "Revision"]);
    expect(items.map((i) => i.getAttribute("aria-checked"))).toEqual(["true", "false"]);
  });

  it("is not drawn at all when the Session has one Pace", () => {
    const { container } = render(
      <PaceMenu pace="standard" paces={["standard"]} onPace={vi.fn()} className="trigger">{(name) => <span>{name}</span>}</PaceMenu>,
      { wrapper: providers("en") },
    );
    expect(container.innerHTML).toBe("");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("changes the Pace the moment another is chosen, and closes", async () => {
    const onPace = mountMenu("standard");
    await userEvent.click(screen.getByRole("button", { name: /Explanation pace/ }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Revision" }));
    expect(onPace).toHaveBeenCalledExactlyOnceWith("revision");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("does nothing when the current Pace is chosen again", async () => {
    const onPace = mountMenu("standard");
    await userEvent.click(screen.getByRole("button", { name: /Explanation pace/ }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Standard" }));
    expect(onPace).not.toHaveBeenCalled();
  });

  it("closes on Escape and gives focus back to its button, and can be driven by keyboard", async () => {
    const onPace = mountMenu("standard");
    const trigger = screen.getByRole("button", { name: /Explanation pace/ });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("menu");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("menu");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await userEvent.keyboard("{Enter}");
    expect(onPace).toHaveBeenCalledOnce();
  });

  it("restores the session's theme and direction on the portal, in Arabic too", async () => {
    mountMenu("standard", "ar");
    await userEvent.click(screen.getByRole("button", { name: /وتيرة الشرح/ }));
    const menu = await screen.findByRole("menu");
    expect(menu.getAttribute("dir")).toBe("rtl");
    expect(menu.closest("[data-surface='session']")?.getAttribute("data-theme")).toBe("dark");
  });
});

describe("ChoiceButtons", () => {
  it("labels the group by the question in the explanation language and answers through the core", async () => {
    const onChoose = vi.fn();
    render(<ChoiceButtons lang="ar" checkpoint={checkpointView({ disabled: ["a"] })!} onChoose={onChoose} />, { wrapper: providers("en") });
    const group = screen.getByRole("group", { name: "متى تعترف إيرباص بالإيراد؟" });
    expect(group.getAttribute("lang")).toBe("ar");
    expect(group.getAttribute("dir")).toBe("rtl");
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["عند توقيع العقد", "عند الدفع", "عند تسليم الطائرات"]);
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(buttons[1]!);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("b");
  });

  it("shows each choice's letter in a badge on the answer panel, hidden from a screen reader", () => {
    render(<ChoiceButtons lang="en" checkpoint={checkpointView()!} onChoose={() => {}} badges />, { wrapper: providers("en") });
    const first = screen.getAllByRole("button")[0]!;
    expect(first.querySelector("[aria-hidden='true']")?.textContent).toBe("A");
    expect(first.textContent).toContain("عند توقيع العقد");
  });
});

describe("NumberAnswer", () => {
  const mountField = (primary = true) => {
    const onAnswer = vi.fn();
    render(
      <NumberAnswer lang="ar" checkpoint={checkpointView({ type: "number", choices: [], field: { label: "الإيراد في 31 يوليو", unit: "دولار" } })!} onAnswer={onAnswer} primary={primary} />,
      { wrapper: providers("en") },
    );
    return onAnswer;
  };

  it("shows the field with its label and unit, and answers with Western or Arabic-Indic digits", async () => {
    const onAnswer = mountField();
    const field = screen.getByRole("textbox", { name: /الإيراد في 31 يوليو/ });
    expect(field.getAttribute("dir")).toBe("ltr");
    expect(screen.getByText("دولار")).toBeTruthy();
    await userEvent.type(field, "٨٠٠٠");
    await userEvent.click(screen.getByRole("button", { name: en.Session.answer }));
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(8000, "٨٠٠٠");
  });

  it("submits on Enter", async () => {
    const onAnswer = mountField();
    await userEvent.type(screen.getByRole("textbox"), "12.5{Enter}");
    expect(onAnswer).toHaveBeenCalledWith(12.5, "12.5");
  });

  it("does not answer with something that is not a number, says so, and clears the message when typing again", async () => {
    const onAnswer = mountField();
    await userEvent.type(screen.getByRole("textbox"), "abc");
    await userEvent.click(screen.getByRole("button", { name: en.Session.answer }));
    expect(onAnswer).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(en.Session.numberInvalid);
    expect(screen.getByRole("textbox").getAttribute("aria-invalid")).toBe("true");
    await userEvent.type(screen.getByRole("textbox"), "1");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is amber only when it is the main button", () => {
    mountField(true);
    expect(screen.getByRole("button", { name: en.Session.answer }).className).toContain("bg-pressable");
    cleanup();
    mountField(false);
    expect(screen.getByRole("button", { name: en.Session.answer }).className).not.toContain("bg-pressable");
  });
});

describe("ConnectionFailed", () => {
  it("replaces the controls with an alert, a retry that re-creates the session and a way back to the course", async () => {
    const a = actions();
    render(<ConnectionFailed actions={a} group="g" className="c" />, { wrapper: providers() });
    expect(screen.getByRole("alert").textContent).toBe(en.Session.connectionFailed);
    expect(screen.getByRole("group", { name: en.Session.controls })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: en.Session.retry }));
    await userEvent.click(screen.getByRole("button", { name: en.Session.backCourse }));
    expect(a.retry).toHaveBeenCalledOnce();
    expect(a.backToCourse).toHaveBeenCalledOnce();
  });
});
