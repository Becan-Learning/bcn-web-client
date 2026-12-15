// @vitest-environment jsdom
import { useRef, useState } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { SessionSnapshot } from "@becan/player";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { canRestartAtNewPace } from "@/lib/session/screen-snapshot";
import { Outline, outlineShape, type OutlineActions } from "./session-outline";
import type { OutlineModel } from "./session-screen";
import { useLessonTopics, type OutlineSource } from "./use-lesson-topics";

/* The Chapter outline in its two shapes: the fixed column (`wide`) with its floating panel, and the sheet (`sheet`) on `compact` and in the full-screen board. The pace is in the control bar,
   not here (`session-controls.test.tsx`). */

afterEach(cleanup);
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});

const snapshot = (over: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  phase: "topic", lesson: "l1", manifest: lessonOne, topic: "a", pace: "standard", paces: ["detailed", "standard", "revision"], topicPace: "standard", resume: null, next: null, back: null,
  loading: false, playback: null, error: null, discussion: null, chip: null, liveAnswersLeft: null, secondsLeft: null, ended: null, slide: null,
  ...over,
});
const topic = (slug: string, title: string) => ({ slug, title: { ar: title, en: title }, checkpoint: false, duration_ms: {}, slide: null, slides: [] }) as never;
const lessonOne = { format: 3, lesson: "l1", release: "20261201-1200", title: { ar: "الأول", en: "First" }, voice_key: "v", stage: "0.3.0", images: [], slide: null,
  topics: [topic("a", "Alpha"), topic("b", "Beta")] } as never;
const lessonTwo = { ...(lessonOne as object), lesson: "l2", release: "20261201-1300", title: { ar: "الثاني", en: "Second" }, topics: [topic("c", "Gamma")] } as never;
const outline = (loadLesson = vi.fn(async () => lessonTwo)): OutlineSource => ({
  chapter: { format: 3, course_id: "c", chapter_id: "ch_1", lessons: [
    { slug: "l1", release: "20261201-1200", title: { ar: "الأول", en: "First" } },
    { slug: "l2", release: "20261201-1300", title: { ar: "الثاني", en: "Second" } },
  ] },
  loadLesson,
});
const actions = (): OutlineActions & { [K in keyof OutlineActions]: ReturnType<typeof vi.fn> } =>
  ({ jump: vi.fn(), setPace: vi.fn(), restartTopic: vi.fn() }) as never;


const NOW_LABEL = "Explaining now";

/** The outline as the screen runs it (`useOutlineState`): the open state, and whoever opened it gets focus back on close, and the topics are fetched always with the column
    and with the sheet when it opens */
function Screen({
  arrangement,
  snap,
  source,
  a,
  lang,
  live = false,
  locale,
}: {
  arrangement: "wide" | "compact";
  snap: SessionSnapshot;
  source: OutlineSource;
  a: OutlineActions;
  lang: "ar" | "en";
  live?: boolean;
  locale: "ar" | "en";
}) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const topics = useLessonTopics(source, arrangement === "wide" || open, snap.manifest);
  const openFrom = (element: HTMLElement) => {
    opener.current = element;
    setOpen(true);
  };
  const model: OutlineModel = { open, setOpen, openFrom, opener: () => opener.current, source, actions: a, topics, live, nowLabel: NOW_LABEL };
  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"}>
      <button type="button" onClick={(event) => openFrom(event.currentTarget)}>Open from the bar</button>
      <Outline model={model} arrangement={arrangement} snapshot={snap} lang={lang} courseName="Calculus" chapterNo={1} />
    </div>
  );
}

function mount(arrangement: "wide" | "compact", { locale = "en", snap = snapshot(), source = outline(), a = actions(), lang = locale, live = false }: {
  locale?: "ar" | "en";
  snap?: SessionSnapshot;
  source?: OutlineSource;
  a?: ReturnType<typeof actions>;
  lang?: "ar" | "en";
  live?: boolean;
} = {}) {
  const messages = locale === "ar" ? ar : en;
  render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <Screen arrangement={arrangement} snap={snap} source={source} a={a} lang={lang} live={live} locale={locale} />
    </NextIntlClientProvider>,
  );
  return { a, t: messages.Session };
}

const railButton = () => screen.getByRole("button", { name: en.Session.outline });
const panel = () => screen.getByRole("region", { name: en.Session.outlineTitle });

describe("the wide rail", () => {
  it("is a fixed column with the Outline button and the Chapter's position, and the panel is closed", async () => {
    mount("wide");
    const rail = screen.getByRole("navigation", { name: en.Session.outlineList });
    expect(within(rail).getByRole("button", { name: en.Session.outline }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region")).toBeNull();
    /* All the Chapter's topics (the current one from the snapshot and the rest fetched): the student's position written for the screen reader */
    expect(await within(rail).findByRole("img", { name: "Topic 1 of 3 in this chapter" })).toBeTruthy();
    expect(within(rail).getByText("1/3")).toBeTruthy();
  });

  it("says how many topics there are when none is playing", async () => {
    mount("wide", { snap: snapshot({ phase: "greeting", lesson: "l1", topic: null }) });
    expect(await screen.findByRole("img", { name: "3 topics in this chapter" })).toBeTruthy();
  });

  it("fetches the Lessons that are not playing as soon as it is shown, once each", async () => {
    const loadLesson = vi.fn(async () => lessonTwo);
    mount("wide", { source: outline(loadLesson) });
    await screen.findByRole("img", { name: "Topic 1 of 3 in this chapter" });
    expect(loadLesson).toHaveBeenCalledOnce();
  });
});

describe("the floating panel", () => {
  it("opens beside the rail on a click with the chapter summary, every Lesson and its Topics, and marks the Topic playing", async () => {
    mount("wide", { live: true });
    await userEvent.click(railButton());
    expect(railButton().getAttribute("aria-expanded")).toBe("true");
    expect(within(panel()).getByRole("heading", { name: en.Session.outlineTitle })).toBeTruthy();
    expect(within(panel()).getByText("Chapter 1 · 2 lessons · 3 topics")).toBeTruthy();
    expect(await within(panel()).findByRole("button", { name: "Gamma" })).toBeTruthy();
    const alpha = within(panel()).getByRole("button", { name: /Alpha/ });
    expect(alpha.getAttribute("aria-current")).toBe("step");
    expect(alpha.textContent).toContain(NOW_LABEL);
    expect(within(panel()).getByRole("button", { name: /Beta/ }).hasAttribute("aria-current")).toBe(false);
    expect(within(panel()).getByRole("button", { name: "Start lesson: Second" })).toBeTruthy();
  });

  it("is a panel in the page, not a dialog: a keyboard open moves focus into it, and Escape folds it and gives focus back to the rail's button", async () => {
    mount("wide");
    railButton().focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).toBeNull();
    const close = within(panel()).getByRole("button", { name: en.Session.closeOutline });
    expect(document.activeElement).toBe(close);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region")).toBeNull();
    expect(document.activeElement).toBe(railButton());
  });

  it("keeps focus on the rail's button when a pointer opens it, and Escape from there folds it", async () => {
    mount("wide");
    await userEvent.click(railButton());
    expect(document.activeElement).toBe(railButton());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("folds on the close button, and a click on the rail's button again", async () => {
    mount("wide");
    await userEvent.click(railButton());
    await userEvent.click(screen.getByRole("button", { name: en.Session.closeOutline }));
    expect(screen.queryByRole("region")).toBeNull();
    await userEvent.click(railButton());
    expect(screen.getByRole("region")).toBeTruthy();
    await userEvent.click(railButton());
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("folds on a click anywhere outside the button and the panel", async () => {
    mount("wide");
    await userEvent.click(railButton());
    await userEvent.click(within(panel()).getByRole("heading"));
    expect(screen.getByRole("region")).toBeTruthy();
    await userEvent.click(document.body);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("opens when the mouse rests on the button and folds a moment after it leaves both the button and the panel", async () => {
    mount("wide");
    await userEvent.hover(railButton());
    await waitFor(() => expect(screen.getByRole("region")).toBeTruthy(), { timeout: 1000 });
    await userEvent.unhover(railButton());
    await waitFor(() => expect(screen.queryByRole("region")).toBeNull(), { timeout: 1500 });
  });

  it("stays open when the mouse moves from the button onto the panel", async () => {
    mount("wide");
    await userEvent.hover(railButton());
    await waitFor(() => expect(screen.getByRole("region")).toBeTruthy(), { timeout: 1000 });
    await userEvent.unhover(railButton());
    await userEvent.hover(panel());
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(screen.getByRole("region")).toBeTruthy();
  });

  it("keeps a panel the mouse opened on the first click, and folds it on the next", async () => {
    mount("wide");
    await userEvent.hover(railButton());
    await waitFor(() => expect(screen.getByRole("region")).toBeTruthy(), { timeout: 1000 });
    await userEvent.click(railButton());
    expect(screen.getByRole("region")).toBeTruthy();
    await userEvent.click(railButton());
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("jumps to a Topic's start or a Lesson's start, and folds so the Stage shows again", async () => {
    const { a } = mount("wide");
    await userEvent.click(railButton());
    await userEvent.click(await within(panel()).findByRole("button", { name: "Gamma" }));
    expect(a.jump).toHaveBeenCalledExactlyOnceWith({ lesson: "l2", topic: "c" });
    expect(screen.queryByRole("region")).toBeNull();

    await userEvent.click(railButton());
    await userEvent.click(within(panel()).getByRole("button", { name: "Start lesson: Second" }));
    expect(a.jump).toHaveBeenLastCalledWith({ lesson: "l2" });
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("marks the Lesson, not a Topic, as current at a Lesson's intro", async () => {
    mount("wide", { snap: snapshot({ phase: "intro", topic: null }) });
    await userEvent.click(railButton());
    expect(within(panel()).getByRole("button", { name: "Start lesson: First" }).getAttribute("aria-current")).toBe("true");
    expect(within(panel()).getByRole("button", { name: "Alpha" }).hasAttribute("aria-current")).toBe(false);
  });

  it("says when a Lesson's Topics did not load and fetches them again on retry, leaving the Lesson itself jumpable", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const loadLesson = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValue(lessonTwo);
    const { a } = mount("wide", { source: outline(loadLesson) });
    await userEvent.click(railButton());
    expect((await within(panel()).findByRole("alert")).textContent).toBe(en.Session.topicsFailed);
    await userEvent.click(within(panel()).getByRole("button", { name: en.Session.retry }));
    expect(await within(panel()).findByRole("button", { name: "Gamma" })).toBeTruthy();
    expect(loadLesson).toHaveBeenCalledTimes(2);
    await userEvent.click(within(panel()).getByRole("button", { name: "Start lesson: Second" }));
    expect(a.jump).toHaveBeenCalledWith({ lesson: "l2" });
    consoleError.mockRestore();
  });

  it("announces the loading of Topics politely, and stops when they arrive", async () => {
    let finish!: (m: never) => void;
    const loadLesson = vi.fn(() => new Promise<never>((resolve) => { finish = resolve; }));
    mount("wide", { source: outline(loadLesson as never) });
    await userEvent.click(railButton());
    const live = () => panel().querySelector('[aria-live="polite"]');
    expect(live()?.textContent).toBe(en.Session.topicsLoading);
    finish(lessonTwo);
    await waitFor(() => expect(live()?.textContent).toBe(""));
  });
});

describe("the sheet", () => {
  it("renders nothing until it is opened, and then is a dialog with the course, the chapter, the explanation language and the support link", async () => {
    mount("compact");
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Open from the bar" }));
    const dialog = screen.getByRole("dialog", { name: en.Session.outlineTitle });
    expect(within(dialog).getByText("Calculus · Chapter 1")).toBeTruthy();
    expect(within(dialog).getByText(en.Session.explainedIn.en)).toBeTruthy();
    const help = within(dialog).getByRole("link", { name: en.Session.help });
    expect(help.getAttribute("target")).toBe("_blank");
    expect(help.getAttribute("href")).toContain("https://wa.me/");
  });

  it("fetches the other Lessons only once it opens", async () => {
    const loadLesson = vi.fn(async () => lessonTwo);
    mount("compact", { source: outline(loadLesson) });
    expect(loadLesson).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Open from the bar" }));
    expect(await screen.findByRole("button", { name: "Gamma" })).toBeTruthy();
    expect(loadLesson).toHaveBeenCalledOnce();
  });

  it("traps focus, closes on a jump to a Topic and gives focus back to what opened it", async () => {
    const { a } = mount("compact");
    const opener = screen.getByRole("button", { name: "Open from the bar" });
    await userEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: en.Session.outlineTitle });
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 8; i++) {
      await userEvent.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await userEvent.click(await within(dialog).findByRole("button", { name: "Gamma" }));
    expect(a.jump).toHaveBeenCalledWith({ lesson: "l2", topic: "c" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it("closes on Escape and on its close button, returning focus to the opener each time", async () => {
    mount("compact");
    const opener = screen.getByRole("button", { name: "Open from the bar" });
    await userEvent.click(opener);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: en.Session.closeOutline }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it("shows the Chapter's progress and the Lessons with Topics, the playing Topic marked", async () => {
    mount("compact", { live: true });
    await userEvent.click(screen.getByRole("button", { name: "Open from the bar" }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText("Topic 1 of 3 in this chapter")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /Alpha/ }).getAttribute("aria-current")).toBe("step");
    expect(within(dialog).getAllByRole("list").length).toBeGreaterThan(1);
  });
});

describe("right-to-left and left-to-right", () => {
  /* The direction is inherited by the column from the page: no fixed `dir` on it, and no physical property (left/right) in its classes */
  const physical = /(^|\s)(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|text-left|text-right)-/;

  it.each(["ar", "en"] as const)("in %s: the rail and the panel use logical properties only and no fixed direction, with Latin digits", async (locale) => {
    const t = (locale === "ar" ? ar : en).Session;
    mount("wide", { locale });
    const rail = screen.getByRole("navigation", { name: t.outlineList });
    for (const element of [rail, ...rail.querySelectorAll("*")]) {
      expect(element.getAttribute("class") ?? "").not.toMatch(physical);
      expect(element.hasAttribute("dir")).toBe(false);
    }
    await userEvent.click(screen.getByRole("button", { name: t.outline }));
    const section = screen.getByRole("region", { name: t.outlineTitle });
    expect(section.className).toContain("start-[calc(100%+1rem)]");
    await within(section).findByRole("button", { name: "Gamma" });
    for (const element of [section, ...section.querySelectorAll("*")]) {
      expect(element.getAttribute("class") ?? "").not.toMatch(physical);
    }
    expect(section.textContent).not.toMatch(/[٠-٩]/);
  });

  it("gives a Lesson title in the other language its own direction inside the page's", async () => {
    mount("wide", { locale: "en", lang: "ar" });
    await userEvent.click(railButton());
    const title = await screen.findByText("الثاني");
    expect(title.getAttribute("lang")).toBe("ar");
    expect(title.getAttribute("dir")).toBe("rtl");
  });
});

describe("where each Topic stands in the outline (before, now, after)", () => {
  /** A topic's position as the student sees it: the current is `aria-current="step"`, what is before it is a filled disc, and what is after it is an empty circle */
  const place = (title: string) => {
    const row = within(screen.getByRole("dialog")).getByRole("button", { name: new RegExp(title) });
    if (row.getAttribute("aria-current") === "step") return "now";
    const marker = row.querySelector('[aria-hidden="true"]');
    return marker?.querySelector(".border-ink-2") ? "before" : marker?.querySelector(".border-ink-3") || marker?.classList.contains("border-ink-3") ? "after" : "unknown";
  };
  const places = async (snap: SessionSnapshot) => {
    /* Each lesson is fetched with its own topics, and the current one takes them from the snapshot */
    mount("compact", { snap, source: outline(vi.fn(async (lesson: { slug: string }) => (lesson.slug === "l1" ? lessonOne : lessonTwo)) as never) });
    await userEvent.click(screen.getByRole("button", { name: "Open from the bar" }));
    for (const name of ["Alpha", "Beta", "Gamma"]) await within(screen.getByRole("dialog")).findByRole("button", { name: new RegExp(name) });
    return { alpha: place("Alpha"), beta: place("Beta"), gamma: place("Gamma") };
  };

  it("marks the Topics before the playing one, the playing one, and the ones after it, across Lessons", async () => {
    expect(await places(snapshot({ topic: "a" }))).toEqual({ alpha: "now", beta: "after", gamma: "after" });
  });

  it("moves the mark to the next Topic in the same Lesson", async () => {
    expect(await places(snapshot({ topic: "b" }))).toEqual({ alpha: "before", beta: "now", gamma: "after" });
  });

  it("marks every Topic of an earlier Lesson as before when a later Lesson is playing", async () => {
    expect(await places(snapshot({ lesson: "l2", manifest: lessonTwo, topic: "c" }))).toEqual({ alpha: "before", beta: "before", gamma: "now" });
  });

  it("marks the earlier Lessons before and the playing Lesson with the later ones after, while a Lesson plays its introduction (no Topic)", async () => {
    expect(await places(snapshot({ lesson: "l2", manifest: lessonTwo, topic: null }))).toEqual({ alpha: "before", beta: "before", gamma: "after" });
    cleanup();
    expect(await places(snapshot({ phase: "greeting", lesson: "l1", topic: null }))).toEqual({ alpha: "after", beta: "after", gamma: "after" });
  });

  it("marks the whole Lesson before, and the next one after, at a Lesson end", async () => {
    expect(await places(snapshot({ phase: "lesson-end", topic: null }))).toEqual({ alpha: "before", beta: "before", gamma: "after" });
  });

  it("marks every Topic before and none as now at the Chapter end", async () => {
    expect(await places(snapshot({ phase: "chapter-end", lesson: "l2", manifest: lessonTwo, topic: null }))).toEqual({ alpha: "before", beta: "before", gamma: "before" });
    expect(screen.getByRole("dialog").querySelector('[aria-current="step"]')).toBeNull();
  });

  it("counts the position in the Chapter from the playing Topic", async () => {
    mount("wide", { snap: snapshot({ topic: "b" }) });
    expect(await screen.findByRole("img", { name: "Topic 2 of 3 in this chapter" })).toBeTruthy();
  });
});

describe("canRestartAtNewPace", () => {
  it("is true only when the playing Topic's Pace differs from the Session's", () => {
    expect(canRestartAtNewPace(snapshot({ pace: "revision", topicPace: "standard" }))).toBe(true);
    expect(canRestartAtNewPace(snapshot({ pace: "standard", paces: ["detailed", "standard", "revision"], topicPace: "standard" }))).toBe(false);
    expect(canRestartAtNewPace(snapshot({ pace: "revision", topicPace: null }))).toBe(false);
    expect(canRestartAtNewPace(snapshot({ pace: "revision", topic: null, topicPace: "standard" }))).toBe(false);
  });
});

describe("outlineShape: the outline's shape in each arrangement", () => {
  it("is the rail with its floating panel on a wide screen, and the sheet on a compact one and the full-screen board", () => {
    expect(outlineShape("wide")).toBe("rail");
    expect(outlineShape("compact")).toBe("sheet");
    expect(outlineShape("board")).toBe("sheet");
  });
});
