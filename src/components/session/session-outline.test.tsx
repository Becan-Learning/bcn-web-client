// @vitest-environment jsdom
import { useRef, useState } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { SessionSnapshot } from "@becan/player";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { OutlineRail, OutlineSheet, OutlineTrack, PACE_SETTLE_MS, type OutlineActions } from "./session-outline";
import { useLessonTopics, type OutlineSource } from "./use-lesson-topics";

/* فهرس الفصل بأشكاله: العمود المطويّ (دوائر الدروس) يمتدّ إلى لوح الفهرس من 768px، والمسار والورقة على الجوال. */

afterEach(cleanup);
let wide = false;
beforeEach(() => {
  wide = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width") ? wide : false, addEventListener: () => {}, removeEventListener: () => {} }));
});

const snapshot = (over: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  phase: "topic", lesson: "l1", manifest: lessonOne, topic: "a", pace: "standard", topicPace: "standard", resume: null, next: null, back: null,
  loading: false, playback: null, error: null, discussion: null, chip: null, liveAnswersLeft: null, secondsLeft: null, ended: null, slide: null,
  ...over,
});
const topic = (slug: string, title: string) => ({ slug, title: { ar: title, en: title }, checkpoint: false, duration_ms: {}, slide: null, slides: [] }) as never;
const lessonOne = { format: 3, lesson: "l1", release: "R1", title: { ar: "الأول", en: "First" }, voice_key: "v", stage: "0.3.0", images: [], slide: null,
  topics: [topic("a", "Alpha"), topic("b", "Beta")] } as never;
const lessonTwo = { ...(lessonOne as object), lesson: "l2", release: "R2", title: { ar: "الثاني", en: "Second" }, topics: [topic("c", "Gamma")] } as never;
const outline = (loadLesson = vi.fn(async () => lessonTwo)): OutlineSource => ({
  chapter: { format: 3, course_id: "c", chapter_id: "ch_1", lessons: [
    { slug: "l1", release: "R1", title: { ar: "الأول", en: "First" } },
    { slug: "l2", release: "R2", title: { ar: "الثاني", en: "Second" } },
  ] },
  loadLesson,
});
const actions = (): OutlineActions & { [K in keyof OutlineActions]: ReturnType<typeof vi.fn> } =>
  ({ jump: vi.fn(), setPace: vi.fn(), restartTopic: vi.fn() }) as never;

function mountRail(locale: "ar" | "en" = "en", snap = snapshot(), source = outline(), a = actions(), lang: "ar" | "en" = locale) {
  const messages = locale === "ar" ? ar : en;
  const view = render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <div dir={locale === "ar" ? "rtl" : "ltr"}>
        <RailIn snap={snap} source={source} a={a} lang={lang} />
      </div>
    </NextIntlClientProvider>,
  );
  return { a, t: messages.Session, view };
}
/** العمود كما تشغّله الشاشة: حالة الفتح، ومن فتحه يستعيد التركيز عند الطيّ */
function RailIn({ lang, ...props }: { snap: SessionSnapshot; source: OutlineSource; a: OutlineActions; lang: "ar" | "en" }) {
  const [expanded, setExpanded] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const topics = useLessonTopics(props.source, expanded, props.snap.manifest);
  return (
    <OutlineRail
      snapshot={props.snap} lang={lang} outline={props.source} actions={props.a} topics={topics} expanded={expanded}
      onExpand={(element) => { opener.current = element; setExpanded(true); }}
      onFold={() => setExpanded(false)} returnFocus={() => opener.current}
    />
  );
}

const expand = () => userEvent.click(screen.getByRole("button", { name: en.Session.openOutline }));
const panel = () => screen.getByRole("region", { name: en.Session.outlineTitle });

describe("the folded rail", () => {
  it("is folded by default: the old Lessons column with one numbered circle per Lesson, the current one marked, and no outline yet", () => {
    const loadLesson = vi.fn(async () => lessonTwo);
    mountRail("en", snapshot(), outline(loadLesson));
    const rail = screen.getByRole("navigation", { name: en.Session.outlineList });
    expect(within(rail).getByText(en.Session.lessonsShort)).toBeTruthy();
    expect(within(rail).getByText("1/2")).toBeTruthy();
    const pips = within(rail).getAllByRole("button").slice(1);
    expect(pips.map((pip) => pip.getAttribute("aria-label"))).toEqual(["1. First — Studying now", "2. Second — Not started"]);
    expect(pips[0]!.getAttribute("aria-current")).toBe("step");
    expect(screen.getByRole("button", { name: en.Session.openOutline }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region")).toBeNull();
    expect(loadLesson).not.toHaveBeenCalled();
  });

  it("jumps to a Lesson's start from its circle", async () => {
    const { a } = mountRail();
    await userEvent.click(screen.getByRole("button", { name: "2. Second — Not started" }));
    expect(a.jump).toHaveBeenCalledExactlyOnceWith({ lesson: "l2" });
  });

  it("marks every Lesson finished, with a check and not by colour alone, once the Chapter is", () => {
    mountRail("en", snapshot({ phase: "greeting", topic: null, resume: { lesson: "l2", topic: "c", finished: true } }));
    expect(screen.getByRole("button", { name: "2. Second — Finished" }).querySelector("svg")).toBeTruthy();
  });
});

describe("the expanded outline", () => {
  it("expands in place of the rail into the outline: Pace, then every Lesson with its Topics, the others fetched on expanding", async () => {
    const loadLesson = vi.fn(async () => lessonTwo);
    mountRail("en", snapshot(), outline(loadLesson));
    await expand();
    expect(screen.queryByRole("navigation", { name: en.Session.outlineList })?.closest("section")).toBe(panel());
    expect(within(panel()).getByRole("radiogroup", { name: en.Session.pace })).toBeTruthy();
    expect(await within(panel()).findByRole("button", { name: "Gamma" })).toBeTruthy();
    expect(loadLesson).toHaveBeenCalledOnce();
    expect(within(panel()).getByRole("button", { name: "Alpha" }).getAttribute("aria-current")).toBe("true");
    expect(within(panel()).getByRole("button", { name: "Beta" }).hasAttribute("aria-current")).toBe(false);
    expect(within(panel()).getByRole("button", { name: "Start lesson: Second" })).toBeTruthy();
  });

  it("is a panel in the page, not a dialog: focus goes to its fold button, Escape folds it and gives focus back to the rail's button", async () => {
    mountRail();
    const trigger = screen.getByRole("button", { name: en.Session.openOutline });
    await userEvent.click(trigger);
    expect(screen.queryByRole("dialog")).toBeNull();
    const fold = screen.getByRole("button", { name: en.Session.closeOutline });
    expect(fold.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(fold);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.openOutline }));
  });

  it("fetches the other Lessons once, however often it expands", async () => {
    const loadLesson = vi.fn(async () => lessonTwo);
    mountRail("en", snapshot(), outline(loadLesson));
    for (let i = 0; i < 2; i++) {
      await expand();
      await screen.findByRole("button", { name: "Gamma" });
      await userEvent.click(screen.getByRole("button", { name: en.Session.closeOutline }));
    }
    expect(loadLesson).toHaveBeenCalledOnce();
  });

  it("jumps to a Topic's start or a Lesson's start; folds afterwards on a tablet, where it floats over the Stage, and stays open where it is docked", async () => {
    const { a } = mountRail();
    await expand();
    await userEvent.click(await screen.findByRole("button", { name: "Gamma" }));
    expect(a.jump).toHaveBeenCalledExactlyOnceWith({ lesson: "l2", topic: "c" });
    expect(screen.queryByRole("region")).toBeNull();

    wide = true;
    await expand();
    await userEvent.click(await screen.findByRole("button", { name: "Start lesson: Second" }));
    expect(a.jump).toHaveBeenLastCalledWith({ lesson: "l2" });
    expect(panel()).toBeTruthy();
  });

  it("marks the Lesson, not a Topic, as current at a Lesson's intro", async () => {
    mountRail("en", snapshot({ phase: "intro", topic: null }));
    await expand();
    expect(screen.getByRole("button", { name: "Start lesson: First" }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("button", { name: "Alpha" }).hasAttribute("aria-current")).toBe(false);
  });

  it("says when a Lesson's Topics did not load and fetches them again on retry, leaving the Lesson itself jumpable", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const loadLesson = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValue(lessonTwo);
    const { a } = mountRail("en", snapshot(), outline(loadLesson));
    await expand();
    expect((await screen.findByRole("alert")).textContent).toBe(en.Session.topicsFailed);
    await userEvent.click(screen.getByRole("button", { name: en.Session.retry }));
    expect(await screen.findByRole("button", { name: "Gamma" })).toBeTruthy();
    expect(loadLesson).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole("button", { name: "Start lesson: Second" }));
    expect(a.jump).toHaveBeenCalledWith({ lesson: "l2" });
    consoleError.mockRestore();
  });

  it("labels the list landmark differently from the panel, and announces the loading of Topics politely", async () => {
    let finish!: (m: never) => void;
    const loadLesson = vi.fn(() => new Promise<never>((resolve) => { finish = resolve; }));
    mountRail("en", snapshot(), outline(loadLesson as never));
    await expand();
    expect(within(panel()).getByRole("navigation", { name: en.Session.outlineList })).toBeTruthy();
    const live = panel().querySelector('[aria-live="polite"]');
    expect(live?.textContent).toBe(en.Session.topicsLoading);
    finish(lessonTwo);
    await waitFor(() => expect(panel().querySelector('[aria-live="polite"]')?.textContent).toBe(""));
  });
});

describe("the Pace in the outline", () => {
  it("lists the three Paces with the Session's Pace checked, and changes it", async () => {
    const { a } = mountRail();
    await expand();
    const group = screen.getByRole("radiogroup", { name: en.Session.pace });
    expect(within(group).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Detailed", "Standard", "Revision"]);
    expect(within(group).getByRole("radio", { name: "Standard" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText(en.Session.paceHint)).toBeTruthy();
    await userEvent.click(within(group).getByRole("radio", { name: "Revision" }));
    await waitFor(() => expect(a.setPace).toHaveBeenCalledExactlyOnceWith("revision"));
    expect(panel()).toBeTruthy();
  });

  it("changes the Pace by keyboard", async () => {
    const { a } = mountRail();
    await expand();
    screen.getByRole("radio", { name: "Standard" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Revision" })));
    await userEvent.keyboard(" ");
    await waitFor(() => expect(a.setPace).toHaveBeenCalledExactlyOnceWith("revision"));
  });

  it("changes the Pace once when the choice moves across the options, with the last stop's value", async () => {
    const { a } = mountRail();
    await expand();
    for (const name of ["Detailed", "Revision", "Detailed", "Revision"]) await userEvent.click(screen.getByRole("radio", { name }));
    expect(screen.getByRole("radio", { name: "Revision" }).getAttribute("aria-checked")).toBe("true");
    expect(a.setPace).not.toHaveBeenCalled();
    await waitFor(() => expect(a.setPace).toHaveBeenCalledOnce());
    expect(a.setPace).toHaveBeenCalledWith("revision");
    await new Promise((resolve) => setTimeout(resolve, PACE_SETTLE_MS + 100));
    expect(a.setPace).toHaveBeenCalledOnce();
  });

  it("writes nothing when the choice settles back on the Session's own Pace", async () => {
    const { a } = mountRail();
    await expand();
    await userEvent.click(screen.getByRole("radio", { name: "Revision" }));
    await userEvent.click(screen.getByRole("radio", { name: "Standard" }));
    await new Promise((resolve) => setTimeout(resolve, PACE_SETTLE_MS + 100));
    expect(a.setPace).not.toHaveBeenCalled();
  });

  it("takes an unsettled choice as the decision when the outline folds", async () => {
    const { a } = mountRail();
    await expand();
    await userEvent.click(screen.getByRole("radio", { name: "Detailed" }));
    await userEvent.keyboard("{Escape}");
    expect(a.setPace).toHaveBeenCalledExactlyOnceWith("detailed");
  });

  it("keeps 44px touch targets on the Pace options at every width", async () => {
    mountRail();
    await expand();
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio.className).toContain("h-11");
      expect(radio.className).not.toMatch(/md:h-/);
    }
  });

  it("offers to restart the Topic when its Pace differs from the Session's", async () => {
    const { a } = mountRail("en", snapshot({ pace: "revision", topicPace: "standard" }));
    await expand();
    await userEvent.click(within(panel()).getByRole("button", { name: en.Session.restartTopic }));
    expect(a.restartTopic).toHaveBeenCalledOnce();
  });
});

describe("right-to-left and left-to-right", () => {
  /* الاتجاه يرثه العمود من الصفحة: لا `dir` ثابت عليه، ولا خاصية فيزيائية (يسار/يمين) في أصنافه */
  const physical = /(^|\s)(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|text-left|text-right)-/;

  it.each(["ar", "en"] as const)("in %s: sits on the start edge with logical properties only, and its chevron points where the panel opens", async (locale) => {
    const t = (locale === "ar" ? ar : en).Session;
    mountRail(locale, snapshot(), outline(), actions(), locale);
    const rail = screen.getByRole("navigation", { name: t.outlineList });
    const open = screen.getByRole("button", { name: t.openOutline });
    /* مطويًّا: يشير إلى نهاية السطر (حيث يمتدّ اللوح)، بدوران يتبع الاتجاه */
    expect(open.querySelector("svg")!.getAttribute("class")).toContain("ltr:-rotate-90 rtl:rotate-90");
    for (const element of [rail, ...rail.querySelectorAll("*")]) {
      expect(element.getAttribute("class") ?? "").not.toMatch(physical);
      expect(element.hasAttribute("dir")).toBe(false);
    }
    await userEvent.click(open);
    const section = screen.getByRole("region", { name: t.outlineTitle });
    expect(section.className).toContain("start-0");
    /* ممدودًا: زرّ الطيّ يشير إلى البداية */
    expect(screen.getByRole("button", { name: t.closeOutline }).querySelector("svg")!.getAttribute("class")).toContain("ltr:rotate-90 rtl:-rotate-90");
    for (const element of [section, ...section.querySelectorAll("*")]) {
      expect(element.getAttribute("class") ?? "").not.toMatch(physical);
    }
    /* الأرقام لاتينية، والعناوين تبدأ من بداية السطر */
    expect(within(section).getByRole("button", { name: t.jumpLesson.replace("{lesson}", locale === "ar" ? "الثاني" : "Second") }).textContent).toMatch(/^2/);
    expect(section.textContent).not.toMatch(/[٠-٩]/);
  });

  it("gives a Lesson title in the other language its own direction inside the page's", async () => {
    mountRail("en", snapshot(), outline(), actions(), "ar");
    await userEvent.click(screen.getByRole("button", { name: en.Session.openOutline }));
    const title = await screen.findByText("الثاني");
    expect(title.getAttribute("lang")).toBe("ar");
    expect(title.getAttribute("dir")).toBe("rtl");
    expect(title.className).toContain("text-start");
  });
});

describe("on a phone", () => {
  function Phone({ a, source }: { a: OutlineActions; source: OutlineSource }) {
    const [open, setOpen] = useState(false);
    const opener = useRef<HTMLElement | null>(null);
    const snap = snapshot();
    const topics = useLessonTopics(source, open, snap.manifest);
    return (
      <>
        <OutlineTrack snapshot={snap} lang="en" outline={source} actions={a} open={open} onOpen={(element) => { opener.current = element; setOpen(true); }} />
        <OutlineSheet
          open={open} onOpenChange={setOpen} onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus(); }}
          snapshot={snap} lang="en" outline={source} actions={a} topics={topics}
        />
      </>
    );
  }
  const mountPhone = (a = actions()) => {
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Phone a={a} source={outline()} />
      </NextIntlClientProvider>,
    );
    return a;
  };

  it("shows the Lessons as a track of circles that jump to a Lesson", async () => {
    const a = mountPhone();
    const track = screen.getByRole("list", { name: en.Session.outlineList });
    expect(within(track).getAllByRole("button")).toHaveLength(2);
    await userEvent.click(within(track).getByRole("button", { name: "2. Second — Not started" }));
    expect(a.jump).toHaveBeenCalledWith({ lesson: "l2" });
  });

  it("opens the outline as a sheet that traps focus, closes on a jump and gives focus back", async () => {
    const a = mountPhone();
    const trigger = screen.getByRole("button", { name: en.Session.openOutline });
    await userEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: en.Session.outlineTitle });
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 8; i++) {
      await userEvent.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await userEvent.click(await within(dialog).findByRole("button", { name: "Gamma" }));
    expect(a.jump).toHaveBeenCalledWith({ lesson: "l2", topic: "c" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("takes an unsettled Pace as the decision when the sheet closes on Escape", async () => {
    const a = mountPhone();
    await userEvent.click(screen.getByRole("button", { name: en.Session.openOutline }));
    await userEvent.click(screen.getByRole("radio", { name: "Detailed" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(a.setPace).toHaveBeenCalledExactlyOnceWith("detailed");
  });
});
