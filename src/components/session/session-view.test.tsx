// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { DEFAULT_JSON_LOAD_TIMEOUT_MS, LoadTimeoutError, QUESTION_MAX_CHARS, type Session, type SessionEvent, type SessionSnapshot } from "@becan/player";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { ContentNotFoundError } from "@/lib/session/content";
import { openSession } from "@/lib/session/open-session";
import { reloadPage } from "@/lib/session/reload-page";
import { StepTimeoutError, TIMEOUTS_MS } from "@/lib/session/timeouts";
import { createChapterFiles } from "@/lib/session/chapter-files";
import { LateLoadError } from "@/lib/session/late-load";
import { MicError } from "@/lib/session/tutor-room";
import { markTourSeen } from "@/lib/session/tour";
import { playback as playbackSnapshot } from "@/lib/session/snapshot.test-helper";
import { SessionView } from "./session-view";
import { LAYOUT_MEDIA, type LayoutClass } from "./use-session-layout";
import { VIEWPORTS, stubViewport } from "./viewport.test-helper";
import { createPlayback, loadChapterFiles, releasePlayback, startPlayback, warmChapterFiles } from "@/lib/session/play-session";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => router, Link: (props: ComponentProps<"a">) => <a {...props} /> }));
vi.mock("@/lib/session/play-session", () => ({ loadChapterFiles: vi.fn(), warmChapterFiles: vi.fn(), startPlayback: vi.fn(), createPlayback: vi.fn(), releasePlayback: vi.fn() }));
vi.mock("@/lib/session/open-session", () => ({ openSession: vi.fn() }));
/* The room contract is the real one unless a test makes its chunk fail to load */
const contract = vi.hoisted(() => ({ fail: false }));
vi.mock("@/lib/session/room-contract", async (original) => {
  const real = await original<typeof import("@/lib/session/room-contract")>();
  return { ...real, loadRoomContract: () => (contract.fail ? Promise.reject(new Error("Loading chunk failed")) : real.loadRoomContract()) };
});
vi.mock("@/lib/session/reload-page", () => ({ reloadPage: vi.fn() }));
const tutor = vi.hoisted(() => ({
  dispatch: vi.fn(async (): Promise<unknown> => ({ kind: "ok", token: "jwt", serverUrl: "wss://lk.example.com" })),
}));
vi.mock("@/lib/session/tutor-dispatch", () => ({ callTutor: tutor.dispatch }));
const rooms = vi.hoisted(() => ({ connect: vi.fn(), mic: vi.fn(), audio: vi.fn(() => ({ pause() {}, removeAttribute() {}, remove() {} })), made: [] as unknown[] }));
vi.mock("@/lib/session/tutor-room", () => ({ connectLivekitRoom: rooms.connect, createAgentAudio: rooms.audio, acquireLivekitMic: rooms.mic, MicError: class MicError extends Error { constructor(readonly failure: string) { super(failure); } } }));
const timeClient = vi.hoisted(() => ({
  heartbeat: vi.fn(async (): Promise<unknown> => ({ kind: "reply", reply: { state: "open" } })),
  end: vi.fn(async () => true),
}));
vi.mock("@/lib/session/session-time-client", () => ({ createSessionTimeClient: () => timeClient }));
/* The real viewer (pdf.js) does not run in jsdom: a stand-in that says which file and which page it shows */
vi.mock("./slides-pdf", () => ({
  SlidesPdf: ({ url, tutorPage, explain }: {
    url: string;
    tutorPage: number | null;
    explain?: { targetFor: (page: number) => { lesson: string; topic: string; title: string } | null; onExplain: (to: { lesson: string; topic: string }) => void };
  }) => (
    <div>
      <p data-testid="slides-pdf">{`${url}#${tutorPage}`}</p>
      {/* «اشرح السلايد» (Explain the slide) as the screen resolves it: the target for each page, and a button that jumps to it */}
      {[1, 2, 3, 4, 9].map((page) => {
        const to = explain?.targetFor(page);
        return to ? <button key={page} data-testid={`explain-${page}`} onClick={() => explain!.onExplain(to)}>{`${to.lesson}/${to.topic}/${to.title}`}</button> : null;
      })}
    </div>
  ),
}));

const opened = {
  sessionId: "s1",
  liveAnswers: { cap: 10, used: 0, countShown: true, warnAt: 3 }, resume: null, pace: "standard" as const, paces: ["detailed", "standard", "revision"] as ("detailed" | "standard" | "revision")[],
};
const snapshot = (over: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  phase: "greeting", lesson: "l1", manifest: null, topic: null, pace: "standard", paces: ["detailed", "standard", "revision"], topicPace: null, resume: null, next: null, back: null,
  loading: false, playback: null, error: null,
  discussion: null, chip: null, liveAnswersLeft: null, ended: null, slide: null, ...over,
});

/** What the core sends for a question: valid for the room contract */
const askSend = (text?: string) => ({
  type: "send" as const, turn: 1, ...(text ? { text } : {}),
  moment: "base" as const,
  position: { lesson: "l1", release: "20261201-1200", topic: "t1", pace: "standard" as const, sentence: 0 },
  base: { elements: [], free: [[34, 26, 932, 508] as [number, number, number, number]], said: [] },
  history: { earlier: [], current: [] },
  left: 9,
});

/** A fake core: it keeps the snapshot listener, and the test sends its snapshots. */
function fakeSession() {
  const listeners = new Set<(s: SessionSnapshot) => void>();
  const eventListeners = new Set<(e: SessionEvent) => void>();
  let current = snapshot();
  const session = {
    subscribe: vi.fn((l: (s: SessionSnapshot) => void) => { listeners.add(l); return () => listeners.delete(l); }),
    greet: vi.fn(async () => {}),
    start: vi.fn(async () => true),
    continue: vi.fn(async () => true),
    startOver: vi.fn(async () => true),
    skip: vi.fn(() => true),
    jump: vi.fn(async () => {}),
    back: vi.fn(async () => true),
    setPace: vi.fn(),
    restartTopic: vi.fn(async () => true),
    answerChoice: vi.fn(() => true),
    answerNumber: vi.fn(() => true),
    pause: vi.fn(), resume: vi.fn(async () => {}),
    handleTap: vi.fn(() => null),
    ask: vi.fn(() => true),
    open: vi.fn(() => ({ type: "open" as const, turn: 1 })),
    cancel: vi.fn(() => ({ type: "cancel" as const, turn: 1 })),
    send: vi.fn((text?: string) => askSend(text)),
    noteInput: vi.fn(),
    removeChip: vi.fn(() => true),
    tutor: vi.fn(),
    liveOp: vi.fn(),
    tutorGone: vi.fn(),
    onEvent: vi.fn((l: (e: SessionEvent) => void) => { eventListeners.add(l); return () => eventListeners.delete(l); }),
    snapshot: vi.fn(() => current),
    dispose: vi.fn(),
    takeCountedSeconds: vi.fn(() => 0),
    reportHeartbeat: vi.fn(),
  };
  return { session: session as unknown as Session & typeof session, emitEvent: (e: SessionEvent) => act(() => { for (const l of [...eventListeners]) l(e); }), emit: (s: SessionSnapshot) => act(() => { current = s; for (const l of [...listeners]) l(s); }) };
}

/** The Allowance's `resetsAt` the page passes down; a test sets it before mounting */
let resetsAt: string | null = null;
type Languages = ComponentProps<typeof SessionView>["languages"];
const tree = (locale: "ar" | "en", origins = { json: "/cdn", media: "https://cdn.example.com" }, languages: Languages = ["Arabic", "English"]) => (
  <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
    <SessionView accountId="acc1" courseName="Calculus" courseSlug="calc" chapterNo={3} chapterTitle="الأول" minutes={30} languages={languages} liveAnswersResetsAt={resetsAt}
      origins={origins} />
  </NextIntlClientProvider>
);
function mount(locale: "ar" | "en" = "ar", languages?: Languages) {
  return render(tree(locale, undefined, languages));
}

const playback = { audio: {}, clock: {} } as never;
/** The screen at a size of one layout class (`phone` is the default). It is switched during the test so the event arrives */
function stubLayout(initial: LayoutClass) {
  const viewport = stubViewport(VIEWPORTS[initial]);
  return { set: (next: LayoutClass) => viewport.resize(VIEWPORTS[next]) };
}
/** The «اسأل» (Ask) status: the permanent live region outside the chat panel. What it says is also read in the open panel */
const askStatus = () => {
  const live = document.querySelector<HTMLElement>('[role="status"][data-ask-status]')!;
  const panel = screen.queryByRole("region", { name: ar.Session.chat });
  expect(panel?.contains(live) ?? false).toBe(false);
  if (panel && live.textContent) expect(panel.textContent).toContain(live.textContent);
  return live;
};
/** The index button: in the bottom bar on a phone, and in the index column on `wide` */
const outlineButton = (locale: "ar" | "en" = "en") => screen.getByRole("button", { name: (locale === "ar" ? ar : en).Session.outline });
const stageOf = (container: HTMLElement) => container.querySelector('svg[data-tour="stage"]') as SVGSVGElement;

/** What each topic explains of the slides, keyed `lesson/topic`; reset before each test */
const taughtSlides: Record<string, { file: string; pages: number[] }[]> = {};
const lessonFile = (slug: string, topics: string[]) => ({
  format: 3, lesson: slug, release: `R-${slug}`, title: { ar: `درس ${slug}`, en: `Lesson ${slug}` }, voice_key: "v", stage: "0.3.0", images: [],
  topics: topics.map((t) => ({ slug: t, title: { ar: `موضوع ${t}`, en: `Topic ${t}` }, checkpoint: false, duration_ms: {}, slides: taughtSlides[`${slug}/${t}`] ?? [] })),
});
/** A chapter of two lessons; the second lesson's topics come from `lesson.json` through its release's loader as the core reads it */
const loaded = {
  /* The stage's aspect ratio from the engine itself: read from its loaded module */
  stage: { STAGE_W: 1000, STAGE_H: 750 },
  chapter: { format: 3, course_id: "calc", chapter_id: "ch_3", lessons: [
    { slug: "one", release: "R-one", title: { ar: "درس one", en: "Lesson one" } },
    { slug: "two", release: "R-two", title: { ar: "درس two", en: "Lesson two" } },
  ] },
  loader: { id: "chapter-loader", audioUrl: (_scope: string, path: string) => `https://cdn.example.com/${path}` },
  player: {
    releaseLoader: vi.fn((_parent: unknown, lesson: string, release: string) => ({ lesson, release })),
    loadLesson: vi.fn(async (loader: { lesson: string }) => lessonFile(loader.lesson, ["x", "y"])),
  },
} as never;

beforeEach(() => {
  for (const key of Object.keys(taughtSlides)) delete taughtSlides[key];
  markTourSeen("acc1");
  stubLayout("phone");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  vi.mocked(loadChapterFiles).mockResolvedValue(loaded);
  vi.mocked(createPlayback).mockReturnValue(playback);
  vi.mocked(openSession).mockResolvedValue({ kind: "opened", session: opened });
  resetsAt = null;
});
afterEach(async () => {
  cleanup();
  contract.fail = false;
  /* Leaving the screen sends its last heartbeat and `end` after a tick: it is awaited before the mocks are reset so they do not leak into the next test */
  await new Promise((resolve) => setTimeout(resolve, 5));
  timeClient.heartbeat.mockReset().mockResolvedValue({ kind: "reply", reply: { state: "open" } });
  timeClient.end.mockReset().mockResolvedValue(true);
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const open = () => userEvent.click(screen.getByRole("button", { name: ar.Session.open }));

describe("before the Session opens", () => {
  it("shows the Chapter, its length and the explanation language, with no minutes of allowance, and opens nothing yet", () => {
    mount("ar");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("الأول");
    expect(screen.getByRole("group", { name: ar.Session.explanationLanguage })).toBeTruthy();
    expect(screen.queryByText(/باقي لك/)).toBeNull();
    expect(loadChapterFiles).not.toHaveBeenCalled();
    expect(openSession).not.toHaveBeenCalled();
  });
});

describe("opening a Session", () => {
  it("loads the Chapter first, then calls POST /sessions with the chosen explanation language, then plays", async () => {
    const calls: string[] = [];
    vi.mocked(loadChapterFiles).mockImplementation(async () => { calls.push("chapter"); return loaded; });
    vi.mocked(openSession).mockImplementation(async () => { calls.push("open"); return { kind: "opened", session: opened }; });
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    mount();
    await userEvent.click(screen.getByRole("button", { name: "English" }));
    await open();

    await waitFor(() => expect(session.greet).toHaveBeenCalledOnce());
    expect(calls).toEqual(["chapter", "open"]);
    expect(loadChapterFiles).toHaveBeenCalledWith({ json: "/cdn", media: "https://cdn.example.com" }, "calc", 3);
    expect(openSession).toHaveBeenCalledWith({ courseId: "calc", chapterNumber: 3, language: "English" });
    expect(vi.mocked(startPlayback).mock.calls[0]).toEqual([loaded, expect.objectContaining({ language: "English", opened: { pace: opened.pace, paces: opened.paces, resume: opened.resume, liveAnswers: opened.liveAnswers } })]);
  });

  it("drives the Session core from the buttons of the Greeting, and stores what the core reports", async () => {
    const { session, emit } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    mount();
    await open();
    await waitFor(() => expect(session.greet).toHaveBeenCalled());

    emit(snapshot());
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.begin }));
    expect(session.start).toHaveBeenCalledOnce();

    /* The resume-point and pace events reach the server */
    const onEvent = vi.mocked(startPlayback).mock.calls[0][1].onEvent as (e: SessionEvent) => void;
    onEvent({ type: "resume-point", resume: { lesson: "l1", topic: "t1", finished: false } });
    onEvent({ type: "pace", pace: "revision" });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(vi.mocked(fetch).mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      ["/api/v1/me/progress/calc/3", "PUT"],
      ["/api/v1/me/pace", "PUT"],
    ]);
  });

  const choiceSnapshot = () => snapshot({
    phase: "checkpoint",
    playback: {
      phase: "checkpoint", topic: "t", playing: false, loading: false, clip: null, positionMs: 0, durationMs: 0, sentence: null, applied: 0,
      checkpoint: { type: "choice", attempt: 1, awaiting: true, disabled: [], field: null, typed: [], question: "?", choices: [{ key: "a", text: "A" }] },
      greeting: null, generic: null, clipError: null, pace: "standard", error: null, slide: null,
    },
  });

  it("sends every tap on the Stage to the core, which makes a chip of a part and answers a choice, and hides the Stage from assistive technology", async () => {
    const { session, emit } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    const { container } = mount();
    await open();
    await waitFor(() => expect(session.greet).toHaveBeenCalled());
    const stage = stageOf(container);
    expect(stage.getAttribute("aria-hidden")).toBe("true");
    expect(stage.getAttribute("role")).toBeNull();

    emit(snapshot({ phase: "topic" }));
    await userEvent.click(stage);
    expect(session.handleTap).toHaveBeenCalledOnce();

    emit(choiceSnapshot());
    await userEvent.click(stage);
    expect(session.handleTap).toHaveBeenCalledTimes(2);
  });

  it("passes a tap on the Stage to the core with the click's client coordinates, wherever the drawing sits in the frame", async () => {
    const { session, emit } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    const { container } = mount();
    await open();
    await waitFor(() => expect(session.greet).toHaveBeenCalled());
    emit(snapshot({ phase: "topic" }));
    fireEvent.click(stageOf(container), { clientX: 123, clientY: 77 });
    expect(session.handleTap).toHaveBeenCalledExactlyOnceWith(123, 77);
  });

  it("frames the Stage with a wrapper that fills its area, not with a ratio on the svg, which the engine's own class would wipe", async () => {
    stubLayout("wide");
    const { session, emit } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    const { container } = mount();
    await open();
    await waitFor(() => expect(session.greet).toHaveBeenCalled());
    emit(snapshot({ phase: "topic" }));
    const svg = stageOf(container);
    const host = svg.parentElement!;
    const frame = host.parentElement!;
    /* the frame is the bordered, rounded box with the engine's ratio; the host fills it and the svg inside is stretched over it
       and takes the Stage's background colour */
    expect(frame.className).toContain("rounded-lg");
    expect(frame.className).toContain("border-line");
    expect(frame.className).toContain("[aspect-ratio:var(--stage-ratio,4/3)]");
    expect(host.className).toContain("absolute inset-0");
    expect(host.className).toContain("[&>svg]:bg-[var(--c-bg)]");
    expect(frame.className).not.toMatch(/aspect-\[1000\/560\]/);
    /* the engine overwrites the svg's class at creation: nothing the layout needs lives there */
    expect(svg.getAttribute("class")).toBeNull();
    /* the spoken sentence sits right under the frame and keeps two lines */
    const caption = frame.nextElementSibling as HTMLElement;
    expect(caption.className).toContain("h-[calc(2*0.875rem*1.75)]");
  });

  it("takes the Stage's ratio from the engine's own size, for every arrangement of the screen", async () => {
    vi.mocked(loadChapterFiles).mockResolvedValue({ ...(loaded as object), stage: { STAGE_W: 1200, STAGE_H: 800 } } as never);
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    const { container } = mount();
    await open();
    await waitFor(() => expect(session.greet).toHaveBeenCalled());
    const shell = container.querySelector<HTMLElement>('[data-surface="session"]')!;
    expect(shell.style.getPropertyValue("--stage-ratio")).toBe("1200 / 800");
    expect(shell.style.getPropertyValue("--stage-aspect")).toBe("1.5");
  });

  it("answers a choice Checkpoint from its keyboard button through the core", async () => {
    const { session, emit } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    mount();
    await open();
    await waitFor(() => expect(session.greet).toHaveBeenCalled());
    emit(choiceSnapshot());
    await userEvent.click(await screen.findByRole("button", { name: "A" }));
    expect(session.answerChoice).toHaveBeenCalledWith("a");
  });

  it("reads the Resume point and Pace back from POST /sessions: the Greeting offers Continue and the Pace button shows the stored Pace", async () => {
    vi.mocked(openSession).mockResolvedValue({
      kind: "opened",
      session: { ...opened, resume: { lesson: "one", topic: "y", finished: false }, pace: "revision" },
    });
    const { session, emit } = fakeSession();
    /* The fake core returns from its snapshot what it was given at creation, as the real one does */
    vi.mocked(startPlayback).mockImplementation(((_loaded: unknown, options: { opened: { pace: SessionSnapshot["pace"]; resume: SessionSnapshot["resume"] } }) => {
      session.snapshot.mockReturnValue(snapshot({ resume: options.opened.resume, pace: options.opened.pace }));
      return session;
    }) as never);
    mount("en");
    await userEvent.click(screen.getByRole("button", { name: en.Session.open }));
    await waitFor(() => expect(session.greet).toHaveBeenCalled());
    emit(session.snapshot());

    await userEvent.click(await screen.findByRole("button", { name: en.Session.continueFrom }));
    expect(session.continue).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: en.Session.begin })).toBeNull();
    /* The stored session pace is what the pace button in the bar says */
    await userEvent.click(screen.getByRole("button", { name: en.Session.paceNow.replace("{pace}", en.Session.paceOptions.revision) }));
    expect((await screen.findByRole("menuitemradio", { name: "Revision" })).getAttribute("aria-checked")).toBe("true");
  });

  it("says so when a Jump from the outline fails in the core", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { session, emit } = fakeSession();
    session.jump.mockRejectedValueOnce(new Error("NotInChapter"));
    vi.mocked(startPlayback).mockReturnValue(session);
    mount("en");
    await userEvent.click(screen.getByRole("button", { name: en.Session.open }));
    await waitFor(() => expect(session.greet).toHaveBeenCalled());
    emit(snapshot({ phase: "topic", lesson: "one", manifest: lessonFile("one", ["a"]) as never, topic: "a" }));
    await userEvent.click(await screen.findByRole("button", { name: en.Session.outline }));
    await userEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: /Topic a/ }));
    expect((await screen.findByRole("alert")).textContent).toBe(en.Session.jumpFailed);
    consoleError.mockRestore();
  });

  it("moves around the Chapter through the core: the outline's Jumps, Back, a Pace change and the Topic restart", async () => {
    const { session, emit } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    mount("en");
    await userEvent.click(screen.getByRole("button", { name: "English" }));
    await userEvent.click(screen.getByRole("button", { name: en.Session.open }));
    await waitFor(() => expect(session.greet).toHaveBeenCalled());
    const manifest = lessonFile("one", ["a", "b"]) as never;
    emit(snapshot({ phase: "topic", lesson: "one", manifest, topic: "a", pace: "revision", topicPace: "standard", back: { lesson: "one", topic: "a" } }));

    await userEvent.click(await screen.findByRole("button", { name: en.Session.outline }));
    /* The second lesson's topics were fetched through its release's loader, and the current one's topics come from the snapshot with no fetch */
    await userEvent.click(await screen.findByRole("button", { name: "Topic y" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const player = (loaded as unknown as { player: { releaseLoader: ReturnType<typeof vi.fn>; loadLesson: ReturnType<typeof vi.fn> } }).player;
    expect(player.releaseLoader).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "chapter-loader" }), "two", "R-two");
    expect(session.jump).toHaveBeenCalledExactlyOnceWith({ lesson: "two", topic: "y" });

    await userEvent.click(screen.getByRole("button", { name: en.Session.backToPlace }));
    expect(session.back).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: en.Session.restartTopic }));
    expect(session.restartTopic).toHaveBeenCalledOnce();

    await userEvent.click(screen.getByRole("button", { name: /Explanation pace/ }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Detailed" }));
    await waitFor(() => expect(session.setPace).toHaveBeenCalledExactlyOnceWith("detailed"));
  });

  it("disposes the Session and releases the audio when the student leaves", async () => {
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    const { unmount } = mount();
    await open();
    await waitFor(() => expect(session.greet).toHaveBeenCalled());
    unmount();
    expect(session.dispose).toHaveBeenCalledOnce();
    expect(releasePlayback).toHaveBeenCalledWith(playback);
  });

  it("creates the audio and its clock once per open Session, however often the Session is re-created", async () => {
    const first = fakeSession(), second = fakeSession();
    vi.mocked(startPlayback).mockReturnValueOnce(first.session).mockReturnValueOnce(second.session);
    mount();
    await open();
    await waitFor(() => expect(first.session.greet).toHaveBeenCalled());
    first.emit(snapshot({ error: "boom" }));
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.retry }));
    await waitFor(() => expect(second.session.greet).toHaveBeenCalled());
    expect(createPlayback).toHaveBeenCalledOnce();
    expect(vi.mocked(startPlayback).mock.calls[1][1].clock).toBe(vi.mocked(startPlayback).mock.calls[0][1].clock);
  });

  it("re-creates the Session in place on Retry, from the last Resume point and Pace, without a second POST /sessions", async () => {
    const first = fakeSession(), second = fakeSession();
    vi.mocked(startPlayback).mockReturnValueOnce(first.session).mockReturnValueOnce(second.session);
    mount();
    await open();
    await waitFor(() => expect(first.session.greet).toHaveBeenCalled());
    const onEvent = vi.mocked(startPlayback).mock.calls[0][1].onEvent as (e: SessionEvent) => void;
    onEvent({ type: "resume-point", resume: { lesson: "l1", topic: "t4", finished: false } });
    onEvent({ type: "pace", pace: "detailed" });
    first.emit(snapshot({ error: "audio failed" }));
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.retry }));

    await waitFor(() => expect(second.session.greet).toHaveBeenCalledOnce());
    expect(first.session.dispose).toHaveBeenCalledOnce();
    expect(openSession).toHaveBeenCalledOnce();
    expect(loadChapterFiles).toHaveBeenCalledOnce();
    expect(vi.mocked(startPlayback).mock.calls[1][1].opened).toEqual({ pace: "detailed", paces: opened.paces, resume: { lesson: "l1", topic: "t4", finished: false }, liveAnswers: opened.liveAnswers });
  });

  it("does not restart a running Session when the page re-renders with equal origins (router.refresh)", async () => {
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    const { rerender } = mount();
    await open();
    await waitFor(() => expect(session.greet).toHaveBeenCalledOnce());
    rerender(tree("ar", { json: "/cdn", media: "https://cdn.example.com" }));
    rerender(tree("ar", { json: "/cdn", media: "https://cdn.example.com" }));
    expect(startPlayback).toHaveBeenCalledOnce();
    expect(session.dispose).not.toHaveBeenCalled();
    expect(session.greet).toHaveBeenCalledOnce();
  });

  it("leaves for the Course page from the × before a Session is open", async () => {
    mount();
    await userEvent.click(screen.getByRole("button", { name: ar.Session.exit }));
    expect(router.push).toHaveBeenCalledWith("/c/calc");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("leaves for the Course page from the top bar's End once confirmed, after the Session is open", async () => {
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    mount();
    await open();
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.end }));
    expect(router.push).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.endSession.confirm }));
    expect(router.push).toHaveBeenCalledWith("/c/calc");
  });
});

describe("asking by typing", () => {
  type FakeRoom = {
    agentPresent: boolean; sent: { topic: string; message: Record<string, unknown> }[]; silenced: boolean; closed: boolean;
    events: { onTutor(raw: unknown): void; onStage(raw: unknown): void; onAgentJoined(): void; onAgentLeft(): void; onDisconnected(): void; onAudioBlocked(blocked: boolean): void };
    unlocked: number;
    join: { serverUrl: string; token: string };
  };
  const made: FakeRoom[] = [];
  const played: string[] = [];
  const order: string[] = [];
  const audios: { onended: (() => void) | null }[] = [];
  const topicSnapshot = (over: Partial<SessionSnapshot> = {}) =>
    snapshot({ phase: "topic", lesson: "one", topic: "a", manifest: lessonFile("one", ["a", "b"]) as never, ...over });

  beforeEach(() => {
    made.length = 0;
    played.length = 0;
    order.length = 0;
    audios.length = 0;
    vi.stubGlobal("Audio", class {
      constructor() { audios.push(this); }
      src = "";
      onerror: (() => void) | null = null;
      onended: (() => void) | null = null;
      play = vi.fn(async () => { played.push(this.src); order.push("ack"); });
      pause = vi.fn();
    });
    rooms.connect.mockImplementation(async (join: FakeRoom["join"], events: FakeRoom["events"]) => {
      const room: FakeRoom & Record<string, unknown> = {
        agentPresent: true, sent: [], silenced: false, closed: false, unlocked: 0, events, join,
        publish: async (topic: string, json: string) => { order.push(`publish ${topic}`); room.sent.push({ topic, message: JSON.parse(json) }); },
        unlockAudio: () => { room.unlocked += 1; },
        publishMic: async () => { order.push("publish mic"); },
        unpublishMic: async () => { order.push("unpublish mic"); },
        setSilenced: (value: boolean) => { room.silenced = value; },
        disconnect: () => { room.closed = true; },
      };
      made.push(room);
      return room;
    });
  });

  /** A core open on a topic, with a discussion that `ask()` and `send()` open as the real one does */
  async function openTopic() {
    const fake = fakeSession();
    fake.session.ask.mockImplementation(() => { fake.emit(topicSnapshot({ discussion: { opened: "base", turns: 0 } })); return true; });
    vi.mocked(startPlayback).mockReturnValue(fake.session);
    const view = mount();
    await open();
    await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
    fake.emit(topicSnapshot());
    /* The panel is opened here by a tap on the stage (a slide, then it goes away), not from «اسأل» (Ask): «اسأل» puts focus in the box, and that is an intent that calls the tutor,
       and the tests below start before the intent. Opening «اسأل» and focusing it are in the panel tests below. */
    fake.emit(topicSnapshot({ chip: { id: "x", chain: ["x"], meaning: "choice", text: "x" } }));
    fake.emit(topicSnapshot());
    await screen.findByRole("region", { name: ar.Session.chat });
    const box = await screen.findByRole("textbox", { name: ar.Session.ask.label });
    return { ...fake, box, view };
  }

  it("does not call the tutor on a tap alone, shows the tapped part as a removable chip and asks only when the chat box is focused", async () => {
    const { session, emit, box, view } = await openTopic();
    const chip = { id: "cp/b", chain: ["cp", "cp/b"], meaning: "choice", text: "Accrual basis" };
    await userEvent.click(stageOf(view.container));
    emit(topicSnapshot({ discussion: { opened: "base", turns: 0 }, chip }));
    expect(session.handleTap).toHaveBeenCalledOnce();
    expect(await screen.findByText("Accrual basis")).toBeTruthy();
    expect(tutor.dispatch).not.toHaveBeenCalled();
    expect(rooms.connect).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "أزل الجزء المحدّد: Accrual basis" }));
    expect(session.removeChip).toHaveBeenCalledOnce();

    await userEvent.click(box);
    expect(session.ask).toHaveBeenCalledOnce();
    await waitFor(() => expect(rooms.connect).toHaveBeenCalledOnce());
    expect(tutor.dispatch).toHaveBeenCalledExactlyOnceWith("s1");
    expect(made[0]!.join).toMatchObject({ serverUrl: "wss://lk.example.com", token: "jwt" });
    expect(rooms.audio).toHaveBeenCalledOnce();
  });

  it("plays an Acknowledgement of the voice on Send before the question goes out, then shows the question and the answer's text", async () => {
    const { session, box } = await openTopic();
    await userEvent.click(box);
    await waitFor(() => expect(made).toHaveLength(1));
    await userEvent.type(box, "ما هو أساس الاستحقاق؟");
    await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.send }));

    expect(session.send).toHaveBeenCalledExactlyOnceWith("ما هو أساس الاستحقاق؟");
    await waitFor(() => expect(made[0]!.sent).toHaveLength(1));
    expect(played).toEqual(["https://cdn.example.com/voices/v/ar/ack-1.mp3"]);
    expect(order).toEqual(["ack", "publish ask"]);
    expect(made[0]!.sent[0]).toMatchObject({ topic: "ask", message: { type: "send", turn: 1, text: "ما هو أساس الاستحقاق؟" } });
    expect((box as HTMLInputElement).value).toBe("");
    const log = screen.getByRole("log", { name: ar.Session.ask.transcript });
    expect(log.textContent).toContain("ما هو أساس الاستحقاق؟");

    const room = made[0]!;
    act(() => room.events.onTutor({ type: "answer_started", turn: 1, answer: "a1", left: 8 }));
    expect(await within(screen.getByRole("log", { name: ar.Session.ask.transcript })).findByText(ar.Session.ask.answering)).toBeTruthy();
    act(() => room.events.onStage({ seq: 0, answer: "a1", op: { op: "remove", target: "a1-x" } }));
    act(() => room.events.onTutor({ type: "answer_ended", answer: "a1", text: "يعني تسجيل الإيراد عند كسبه.", interrupted: true }));
    expect(await within(screen.getByRole("log", { name: ar.Session.ask.transcript })).findByText("يعني تسجيل الإيراد عند كسبه.")).toBeTruthy();
    expect(within(screen.getByRole("log", { name: ar.Session.ask.transcript })).getByText(ar.Session.ask.interrupted)).toBeTruthy();
    expect(session.tutor).toHaveBeenCalledTimes(2);
    expect(session.liveOp).toHaveBeenCalledOnce();
  });

  it("refuses input past 1,000 characters (the room contract's limit, counted in code points), and sends what it holds", async () => {
    const { session, box } = await openTopic();
    const input = box as HTMLInputElement;
    await userEvent.click(box);
    /* 999 letters and one emoji: two UTF-16 units, one character */
    const full = `${"ب".repeat(999)}😀`;
    fireEvent.change(box, { target: { value: full } });
    expect(input.value).toBe(full);
    await userEvent.type(box, "ت");
    expect(input.value).toBe(full);

    /* A paste that overflows keeps what fits */
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.change(box, { target: { value: "ج".repeat(1_200) } });
    expect(Array.from(input.value)).toHaveLength(QUESTION_MAX_CHARS);

    await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.send }));
    expect(session.send).toHaveBeenCalledExactlyOnceWith("ج".repeat(QUESTION_MAX_CHARS));
  });

  it("asks 'explain this' in the Session's language for a chip sent with no words", async () => {
    const { session, emit, box } = await openTopic();
    const send = screen.getByRole("button", { name: ar.Session.ask.send }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    await userEvent.click(box);
    emit(topicSnapshot({ discussion: { opened: "base", turns: 0 }, chip: { id: "cp/b", chain: ["cp", "cp/b"], meaning: null, text: "" } }));
    expect(send.disabled).toBe(false);
    await userEvent.click(send);
    expect(session.send).toHaveBeenCalledExactlyOnceWith(ar.Session.ask.explainThis.ar);
    await waitFor(() => expect(made[0]!.sent[0]?.message).toMatchObject({ text: "اشرح لي هذا الجزء." }));
  });

  it("goes on with Base content from Continue, and keeps a Discussion's controls to Continue instead of Play", async () => {
    const { session, emit, box } = await openTopic();
    emit(topicSnapshot({ discussion: { opened: "base", turns: 0 } }));
    expect(screen.queryByRole("button", { name: ar.Session.play })).toBeNull();
    await userEvent.click(box);
    await waitFor(() => expect(made).toHaveLength(1));
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.continue }));
    expect(session.continue).toHaveBeenCalledOnce();

    emit(topicSnapshot({ discussion: null }));
    await waitFor(() => expect(made[0]!.silenced).toBe(true));
    expect(screen.queryByRole("button", { name: ar.Session.continue })).toBeNull();
    expect(made[0]!.closed).toBe(false);
  });

  it("calls the tutor again for a follow-up after the agent left, and the question gets through", async () => {
    const { box } = await openTopic();
    await userEvent.click(box);
    await waitFor(() => expect(made).toHaveLength(1));
    act(() => { made[0]!.agentPresent = false; made[0]!.events.onAgentLeft(); });
    expect(made[0]!.closed).toBe(true);

    await userEvent.type(box, "وسؤال ثانٍ");
    await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.send }));
    await waitFor(() => expect(made).toHaveLength(2));
    expect(tutor.dispatch).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(made[1]!.sent).toHaveLength(1));
    expect(made[1]!.sent[0]!.message).toMatchObject({ type: "send", text: "وسؤال ثانٍ" });
  });

  it("says so when the tutor cannot be reached, and resends the question from its retry button", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    tutor.dispatch.mockResolvedValue({ kind: "failed" });
    const { box } = await openTopic();
    await userEvent.type(box, "سؤال");
    await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.send }));
    expect((await screen.findAllByText(ar.Session.ask.failed.unavailable)).length).toBeGreaterThan(0);
    expect(made).toHaveLength(0);

    tutor.dispatch.mockResolvedValue({ kind: "ok", token: "jwt", serverUrl: "wss://lk.example.com" });
    await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.retry }));
    await waitFor(() => expect(made[0]!.sent).toHaveLength(1));
    expect(made[0]!.sent[0]!.message).toMatchObject({ text: "سؤال" });
  });

  describe("the Live answer cap", () => {
    const chatBox = () => screen.getByRole("textbox", { name: ar.Session.ask.label }) as HTMLInputElement;
    const micButton = () => screen.getByRole("button", { name: ar.Session.ask.voice.ask }) as HTMLButtonElement;
    const sendButton = () => screen.getByRole("button", { name: ar.Session.ask.send }) as HTMLButtonElement;
    const status = askStatus;
    /* The Live answer line under the box is the panel's last status region */
    const notice = () => within(screen.getByRole("region", { name: ar.Session.chat })).getAllByRole("status").at(-1)!;
    const awaitingCheckpoint = {
      phase: "checkpoint", topic: "a", playing: false, loading: false, clip: null, positionMs: 0, durationMs: 0, sentence: null, applied: 0,
      checkpoint: { type: "choice", attempt: 1, awaiting: true, disabled: [], field: null, typed: [], question: "?", choices: [{ key: "a", text: "A" }] },
      greeting: null, generic: null, clipError: null, pace: "standard", error: null, slide: null,
    } as never;
    /** What `POST /sessions` says for a paid Plan: no count shown, the warning at 10 */
    const paidOpened = { ...opened, liveAnswers: { cap: 100, used: 0, countShown: false, warnAt: 10 } };

    it("shows a Free student the count of the Period under the box, and nothing with no cap", async () => {
      const { emit } = await openTopic();
      expect(notice().textContent).toBe("");
      emit(topicSnapshot({ liveAnswersLeft: 3 }));
      expect(notice().textContent).toBe("باقي لك 3 أسئلة من الاستخدام الشهري");
      emit(topicSnapshot({ liveAnswersLeft: 1 }));
      expect(notice().textContent).toBe("باقي لك سؤال واحد من الاستخدام الشهري");
      emit(topicSnapshot({ liveAnswersLeft: 10 }));
      expect(notice().textContent).toBe("باقي لك 10 أسئلة من الاستخدام الشهري");
      expect(notice().textContent).not.toMatch(/الحصة/);
      emit(topicSnapshot({ liveAnswersLeft: null }));
      expect(notice().textContent).toBe("");
      expect(chatBox().disabled).toBe(false);
      expect(status().textContent).toBe("");
    });

    it("at the cap disables the box, the mic and Send for Free, says the Period is used with the date it comes back and a plans button, while Continue and the other controls work", async () => {
      resetsAt = "2026-12-30T21:00:00Z";
      const { session, emit } = await openTopic();
      emit(topicSnapshot({ discussion: { opened: "base", turns: 1 }, liveAnswersLeft: 0 }));
      expect(chatBox().disabled).toBe(true);
      expect(micButton().disabled).toBe(true);
      expect(sendButton().disabled).toBe(true);
      expect(chatBox().getAttribute("placeholder")).toBe(ar.Session.ask.placeholderBlocked);
      expect(status().textContent).toBe("");
      expect(notice().textContent).toContain("خلصت أسئلتك المجانية من الاستخدام الشهري، وترجع لك في 31 ديسمبر 2026.");
      expect(notice().textContent).not.toMatch(/\d+ أسئلة|الحصة/);
      const plans = within(notice()).getByRole("link", { name: ar.Session.ask.notice.plans });
      expect(plans.getAttribute("href")).toBe("/plans?course=calc");
      expect(within(notice()).queryByRole("link", { name: ar.Session.ask.notice.support })).toBeNull();

      await userEvent.click(micButton());
      expect(session.open).not.toHaveBeenCalled();
      expect(tutor.dispatch).not.toHaveBeenCalled();

      await userEvent.click(screen.getByRole("button", { name: ar.Session.continue }));
      expect(session.continue).toHaveBeenCalledOnce();
      expect((outlineButton("ar") as HTMLButtonElement).disabled).toBe(false);
    });

    it("says the Free cap without a date when the Allowance could not be read, and in English too", async () => {
      vi.mocked(startPlayback).mockClear();
      const fake = fakeSession();
      vi.mocked(startPlayback).mockReturnValue(fake.session);
      mount("en");
      await userEvent.click(screen.getByRole("button", { name: en.Session.open }));
      await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
      fake.emit(topicSnapshot({ liveAnswersLeft: 0 }));
      await userEvent.click(await screen.findByRole("button", { name: en.Session.ask.open }));
      const box = await screen.findByRole("textbox", { name: en.Session.ask.label });
      expect((box as HTMLInputElement).disabled).toBe(true);
      const region = within(screen.getByRole("region", { name: en.Session.chat })).getAllByRole("status").at(-1)!;
      expect(region.textContent).toContain("You've used this Period's free Live answers. The lesson keeps playing.");
      expect(region.textContent).not.toMatch(/session/i);
      expect(within(region).getByRole("link", { name: en.Session.ask.notice.plans }).getAttribute("href")).toBe("/plans?course=calc");
    });

    it("shows a Free student that a Session which opens already at the cap is capped from the start", async () => {
      resetsAt = "2026-12-30T21:00:00Z";
      vi.mocked(openSession).mockResolvedValue({ kind: "opened", session: { ...opened, liveAnswers: { ...opened.liveAnswers, cap: 10, used: 10 } } });
      const { emit } = await openTopic();
      emit(topicSnapshot({ liveAnswersLeft: 0 }));
      expect(chatBox().disabled).toBe(true);
      expect(notice().textContent).toContain("وترجع لك في 31 ديسمبر 2026");
    });

    it("never shows a paid student a number, warns once when the count left reaches the threshold, and lets them dismiss it for good", async () => {
      vi.mocked(openSession).mockResolvedValue({ kind: "opened", session: paidOpened });
      const { emit } = await openTopic();
      emit(topicSnapshot({ liveAnswersLeft: 100 }));
      expect(notice().textContent).toBe("");
      emit(topicSnapshot({ liveAnswersLeft: 11 }));
      expect(notice().textContent).toBe("");
      emit(topicSnapshot({ liveAnswersLeft: 10 }));
      expect(notice().textContent).toBe("للعلم، اقتربت من حد الاستخدام العادل في باقتك.");
      expect(notice().textContent).not.toMatch(/\d/);
      expect(chatBox().disabled).toBe(false);
      emit(topicSnapshot({ liveAnswersLeft: 9 }));
      expect(notice().textContent).toBe("للعلم، اقتربت من حد الاستخدام العادل في باقتك.");

      await userEvent.click(within(notice()).getByRole("button", { name: ar.Session.ask.notice.dismiss }));
      expect(notice().textContent).toBe("");
      emit(topicSnapshot({ liveAnswersLeft: 8 }));
      emit(topicSnapshot({ liveAnswersLeft: 5 }));
      expect(notice().textContent).toBe("");
    });

    it("at the paid cap says the fair-use limit is reached with the WhatsApp button, no number and no date, and Continue works", async () => {
      resetsAt = "2026-12-30T21:00:00Z";
      vi.mocked(openSession).mockResolvedValue({ kind: "opened", session: paidOpened });
      const { session, emit } = await openTopic();
      emit(topicSnapshot({ liveAnswersLeft: 10 }));
      emit(topicSnapshot({ discussion: { opened: "base", turns: 1 }, liveAnswersLeft: 0 }));
      expect(chatBox().disabled).toBe(true);
      expect(micButton().disabled).toBe(true);
      expect(sendButton().disabled).toBe(true);
      expect(notice().textContent).toContain("وصلت إلى حد الاستخدام العادل في باقتك. يمكنك متابعة الدرس.");
      expect(notice().textContent).not.toMatch(/\d|اقتربت|الاستخدام الشهري/);
      const support = within(notice()).getByRole("link", { name: ar.Session.ask.notice.support });
      expect(support.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
      expect(within(notice()).queryByRole("link", { name: ar.Session.ask.notice.plans })).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: ar.Session.continue }));
      expect(session.continue).toHaveBeenCalledOnce();
    });

    it("says the fair-use cap in English", async () => {
      vi.mocked(openSession).mockResolvedValue({ kind: "opened", session: paidOpened });
      const fake = fakeSession();
      vi.mocked(startPlayback).mockReturnValue(fake.session);
      mount("en");
      await userEvent.click(screen.getByRole("button", { name: en.Session.open }));
      await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
      fake.emit(topicSnapshot({ liveAnswersLeft: 10 }));
      await userEvent.click(await screen.findByRole("button", { name: en.Session.ask.open }));
      const region = () => within(screen.getByRole("region", { name: en.Session.chat })).getAllByRole("status").at(-1)!;
      expect(region().textContent).toBe("Heads up: you're close to your Plan's fair-use limit.");
      fake.emit(topicSnapshot({ liveAnswersLeft: 0 }));
      expect(region().textContent).toContain("You've reached the fair-use limit of your Plan. You can keep going with the lesson.");
      expect(within(region()).getByRole("link", { name: en.Session.ask.notice.support })).toBeTruthy();
    });

    it("ignores a tap on the Stage at the cap: no Discussion that cannot be answered", async () => {
      const { session, emit, view } = await openTopic();
      emit(topicSnapshot({ liveAnswersLeft: 0 }));
      await userEvent.click(stageOf(view.container));
      expect(session.handleTap).not.toHaveBeenCalled();
    });

    it("still lets a tap choose an answer to the Checkpoint at the cap", async () => {
      const { session, emit, view } = await openTopic();
      emit(topicSnapshot({ liveAnswersLeft: 0, playback: awaitingCheckpoint }));
      await userEvent.click(stageOf(view.container));
      expect(session.handleTap).toHaveBeenCalledOnce();
    });

    it("blocks after the worker refuses because the Session closed, and leaves the ending to the heartbeat", async () => {
      const { session, box } = await openTopic();
      await userEvent.click(box);
      await waitFor(() => expect(made).toHaveLength(1));
      await userEvent.type(box, "سؤال");
      await userEvent.click(sendButton());
      await waitFor(() => expect(made[0]!.sent).toHaveLength(1));
      act(() => made[0]!.events.onTutor({ type: "refused", turn: 1, reason: "session_closed" }));
      await waitFor(() => expect(chatBox().disabled).toBe(true));
      expect(status().textContent).toBe(ar.Session.ask.blocked.session_closed);
      expect(session.dispose).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: ar.Session.backCourse })).toBeNull();
    });
  });

  it("ignores the chat box regaining focus with the window, and counts a click or key on it as intent", async () => {
    const { session, box } = await openTopic();
    act(() => { window.dispatchEvent(new Event("blur")); });
    act(() => box.focus());
    act(() => { window.dispatchEvent(new Event("focus")); });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(session.ask).not.toHaveBeenCalled();
    expect(tutor.dispatch).not.toHaveBeenCalled();

    act(() => box.blur());
    await userEvent.click(box);
    expect(session.ask).toHaveBeenCalledOnce();
    await waitFor(() => expect(tutor.dispatch).toHaveBeenCalledOnce());
  });

  it("shows 'tap to hear the answer' when playback is blocked and unlocks it from that button", async () => {
    const { box } = await openTopic();
    await userEvent.click(box);
    await waitFor(() => expect(made).toHaveLength(1));
    expect(screen.queryByRole("button", { name: ar.Session.ask.hearAnswer })).toBeNull();
    act(() => made[0]!.events.onAudioBlocked(true));
    const before = made[0]!.unlocked;
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.ask.hearAnswer }));
    expect(made[0]!.unlocked).toBe(before + 1);
    act(() => made[0]!.events.onAudioBlocked(false));
    expect(screen.queryByRole("button", { name: ar.Session.ask.hearAnswer })).toBeNull();
  });

  it.each([
    ["the answer waits for a tap to be heard", "audio", ar.Session.ask.hearAnswer],
    ["the tutor cannot be reached", "failure", ar.Session.ask.failed.closed],
  ])("opens the panel that was closed when %s, so it is not missed", async (_name, kind, message) => {
    let answer!: (reply: unknown) => void;
    if (kind === "failure") tutor.dispatch.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    const { box } = await openTopic();
    await userEvent.click(box);
    await waitFor(() => (kind === "failure" ? expect(answer).toBeTruthy() : expect(made).toHaveLength(1)));
    await userEvent.click(screen.getByRole("button", { name: ar.Session.closeChat }));
    expect(screen.queryByRole("region", { name: ar.Session.chat })).toBeNull();
    const live = askStatus();
    await act(async () => (kind === "failure" ? answer({ kind: "closed" }) : made[0]!.events.onAudioBlocked(true)));
    await waitFor(() => expect(screen.getByRole("region", { name: ar.Session.chat }).textContent).toContain(message));
    /* The region was in the page before its text, so it is read */
    expect(askStatus()).toBe(live);
    expect(live.textContent).toBe(message);
  });

  it("keeps the agent muted until the Acknowledgement ends, and always renders the transcript's live region", async () => {
    const { box } = await openTopic();
    const region = screen.getByRole("log", { name: ar.Session.ask.transcript });
    expect(region.tagName).toBe("DIV");
    expect(region.textContent).toBe("");
    await userEvent.click(box);
    await waitFor(() => expect(made).toHaveLength(1));
    await userEvent.type(box, "سؤال");
    await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.send }));
    await waitFor(() => expect(made[0]!.sent).toHaveLength(1));
    expect(made[0]!.silenced).toBe(true);
    act(() => audios[0]!.onended?.());
    await waitFor(() => expect(made[0]!.silenced).toBe(false));
    expect(screen.getByRole("log", { name: ar.Session.ask.transcript })).toBe(region);
    expect(region.textContent).toContain("سؤال");
  });

  it("closes the room when the student leaves", async () => {
    const { box, view } = await openTopic();
    await userEvent.click(box);
    await waitFor(() => expect(made).toHaveLength(1));
    view.unmount();
    expect(made[0]!.closed).toBe(true);
  });

  describe("asking by voice", () => {
    /** A fake mic track that records when it became live and when it was stopped */
    const track = { live: false, stopped: false, setLive: vi.fn(async (live: boolean) => { track.live = live; order.push(live ? "mic live" : "mic muted"); }), stop: vi.fn(() => { track.stopped = true; order.push("mic stop"); }) };
    beforeEach(() => {
      track.live = false;
      track.stopped = false;
      rooms.mic.mockReset().mockImplementation(async () => { order.push("mic captured"); return track; });
    });
    const micButton = () => screen.getByRole("button", { name: ar.Session.ask.voice.ask });
    const status = askStatus;

    it("captures the mic and calls the tutor inside the press, shows getting ready, and opens the mic only after open", async () => {
      const { session } = await openTopic();
      await userEvent.click(micButton());

      expect(session.open).toHaveBeenCalledOnce();
      expect(rooms.mic).toHaveBeenCalledOnce();
      expect(tutor.dispatch).toHaveBeenCalledExactlyOnceWith("s1");
      const listening = await screen.findByRole("button", { name: ar.Session.ask.voice.send });
      expect(status().textContent).toBe(ar.Session.ask.voice.listening);
      expect(screen.getByRole("button", { name: ar.Session.ask.voice.cancel })).toBeTruthy();
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(document.activeElement).toBe(listening);
      /* Muted before it is published, and live only after `open` */
      expect(order).toEqual(["mic captured", "mic muted", "publish mic", "publish ask", "mic live"]);
      expect(made[0]!.sent).toEqual([{ topic: "ask", message: { type: "open", turn: 1 } }]);
      expect(track.live).toBe(true);
    });

    it("shows the recorder inside the panel in place of the text row, not in the bar, and brings the row back with focus on the mic when it ends", async () => {
      await openTopic();
      const panel = () => screen.getByRole("region", { name: ar.Session.chat });
      const bar = () => screen.getByRole("group", { name: ar.Session.controls });
      await userEvent.click(micButton());
      const send = await screen.findByRole("button", { name: ar.Session.ask.voice.send });
      const cancel = screen.getByRole("button", { name: ar.Session.ask.voice.cancel });
      expect(panel().contains(send)).toBe(true);
      expect(panel().contains(cancel)).toBe(true);
      expect(bar().contains(send)).toBe(false);
      expect(bar().contains(cancel)).toBe(false);
      expect(within(panel()).queryByRole("textbox")).toBeNull();
      /* The bar stays with its buttons (Ask, Outline) and the screen's only amber «أرسل سؤالك» (Send your question) */
      expect(within(bar()).getByRole("button", { name: ar.Session.ask.open })).toBeTruthy();
      expect(within(bar()).getByRole("button", { name: ar.Session.outline })).toBeTruthy();
      expect(document.querySelectorAll(".bg-pressable")).toHaveLength(1);
      expect(send.className).toContain("bg-pressable");
      await userEvent.click(cancel);
      expect(within(panel()).getByRole("textbox", { name: ar.Session.ask.label })).toBeTruthy();
      await waitFor(() => expect(document.activeElement).toBe(micButton()));
    });

    it("drops the bar's amber button to outlined while recording, so Send your question is the only amber", async () => {
      const fake = await openTopic();
      fake.emit(topicSnapshot({ phase: "greeting", topic: null, lesson: "one", manifest: null, playback: null }));
      const begin = await screen.findByRole("button", { name: ar.Session.begin });
      expect(begin.querySelector(".bg-pressable")).toBeTruthy();
      await userEvent.click(micButton());
      const send = await screen.findByRole("button", { name: ar.Session.ask.voice.send });
      expect(begin.querySelector(".bg-pressable")).toBeNull();
      expect(document.querySelectorAll(".bg-pressable")).toHaveLength(1);
      expect(send.className).toContain("bg-pressable");
    });

    it("shows getting ready until the agent is in the room, with only Cancel offered", async () => {
      rooms.connect.mockImplementationOnce(async (join: FakeRoom["join"], events: FakeRoom["events"]) => {
        const room = { agentPresent: false, sent: [], silenced: false, closed: false, unlocked: 0, events, join,
          publish: async () => {}, unlockAudio: () => {}, publishMic: async () => { order.push("publish mic"); }, unpublishMic: async () => {},
          setSilenced: () => {}, disconnect: () => {} } as unknown as FakeRoom;
        made.push(room);
        return room;
      });
      await openTopic();
      await userEvent.click(micButton());
      await waitFor(() => expect(made).toHaveLength(1));
      expect(status().textContent).toBe(ar.Session.ask.voice.gettingReady);
      expect(screen.getByRole("button", { name: ar.Session.ask.voice.cancel })).toBeTruthy();
      expect(screen.queryByRole("button", { name: ar.Session.ask.voice.send })).toBeNull();
      expect(track.live).toBe(false);
      expect(order).not.toContain("publish mic");
      made[0]!.agentPresent = true;
      act(() => made[0]!.events.onAgentJoined());
      expect(await screen.findByRole("button", { name: ar.Session.ask.voice.send })).toBeTruthy();
    });

    it("sends: plays the Acknowledgement, shows the transcript as the student's turn, stops the mic and returns focus to the mic button", async () => {
      const { session } = await openTopic();
      await userEvent.click(micButton());
      await userEvent.click(await screen.findByRole("button", { name: ar.Session.ask.voice.send }));

      expect(session.send).toHaveBeenCalledExactlyOnceWith();
      await waitFor(() => expect(made[0]!.sent).toHaveLength(2));
      expect(made[0]!.sent[1]!.message).toMatchObject({ type: "send", turn: 1 });
      expect("text" in made[0]!.sent[1]!.message).toBe(false);
      expect(order.slice(order.indexOf("mic live") + 1)).toEqual(["ack", "mic muted", "publish ask", "mic stop", "unpublish mic"]);
      expect(played).toEqual(["https://cdn.example.com/voices/v/ar/ack-1.mp3"]);
      expect(track.stopped).toBe(true);
      expect(document.activeElement).toBe(micButton());
      expect(screen.getByRole("textbox", { name: ar.Session.ask.label })).toBeTruthy();

      const log = screen.getByRole("log", { name: ar.Session.ask.transcript });
      expect(log.textContent).toContain(ar.Session.ask.voice.transcribing);
      act(() => made[0]!.events.onTutor({ type: "heard", turn: 1, text: "ما هو أساس الاستحقاق؟" }));
      expect(log.textContent).toContain("ما هو أساس الاستحقاق؟");
      expect(log.textContent).not.toContain(ar.Session.ask.voice.transcribing);
      act(() => made[0]!.events.onTutor({ type: "answer_started", turn: 1, answer: "a1", left: 8 }));
      act(() => made[0]!.events.onTutor({ type: "answer_ended", answer: "a1", text: "الجواب", interrupted: false }));
      expect(await within(screen.getByRole("log", { name: ar.Session.ask.transcript })).findByText("الجواب")).toBeTruthy();
    });

    it("announces the transcript as a new item in the log, and sends a spoken refusal after heard back to the mic", async () => {
      await openTopic();
      await userEvent.click(micButton());
      await userEvent.click(await screen.findByRole("button", { name: ar.Session.ask.voice.send }));
      await waitFor(() => expect(made[0]!.sent).toHaveLength(2));
      const pending = within(screen.getByRole("log", { name: ar.Session.ask.transcript })).getByText(ar.Session.ask.voice.transcribing);
      act(() => made[0]!.events.onTutor({ type: "heard", turn: 1, text: "ما هو أساس الاستحقاق؟" }));
      expect(pending.isConnected).toBe(false);
      const log = screen.getByRole("log", { name: ar.Session.ask.transcript });
      expect(log.getAttribute("aria-live")).toBe("polite");
      expect(log.textContent).toContain(`${ar.Session.ask.voice.heard} ما هو أساس الاستحقاق؟`);
      act(() => made[0]!.events.onTutor({ type: "refused", turn: 1, reason: "unavailable" }));
      expect(await within(screen.getByRole("log", { name: ar.Session.ask.transcript })).findByText(ar.Session.ask.voice.refusedHeard)).toBeTruthy();
    });

    it("says what an unheard question needs when it is refused with no transcript", async () => {
      await openTopic();
      await userEvent.click(micButton());
      await userEvent.click(await screen.findByRole("button", { name: ar.Session.ask.voice.send }));
      await waitFor(() => expect(made[0]!.sent).toHaveLength(2));
      act(() => made[0]!.events.onTutor({ type: "refused", turn: 1, reason: "unavailable" }));
      expect(await within(screen.getByRole("log", { name: ar.Session.ask.transcript })).findByText(ar.Session.ask.voice.refusedUnheard)).toBeTruthy();
    });

    it("says so, instead of doing nothing, when the core will not take a question yet", async () => {
      const { session } = await openTopic();
      session.open.mockReturnValueOnce(null as never);
      await userEvent.click(micButton());
      expect(status().textContent).toBe(ar.Session.ask.voice.failed["not-ready"]);
      expect(rooms.mic).not.toHaveBeenCalled();
    });

    it("cancels: stops the mic, publishes cancel, plays nothing", async () => {
      const { session } = await openTopic();
      await userEvent.click(micButton());
      await userEvent.click(await screen.findByRole("button", { name: ar.Session.ask.voice.cancel }));

      expect(session.cancel).toHaveBeenCalledOnce();
      expect(track.stopped).toBe(true);
      await waitFor(() => expect(made[0]!.sent.at(-1)!.message).toEqual({ type: "cancel", turn: 1 }));
      expect(played).toEqual([]);
      expect(document.activeElement).toBe(micButton());
      expect(screen.queryByRole("log", { name: ar.Session.ask.transcript })?.textContent).toBe("");
    });

    it.each([
      ["denied", ar.Session.ask.voice.failed.denied],
      ["no-device", ar.Session.ask.voice.failed["no-device"]],
      ["busy", ar.Session.ask.voice.failed.busy],
    ] as const)("tells the student the mic is %s and keeps the typed box and the mic button", async (failure, message) => {
      rooms.mic.mockImplementation(async () => { throw new MicError(failure); });
      await openTopic();
      await userEvent.click(micButton());

      await waitFor(() => expect(status().textContent).toBe(message));
      expect(screen.getByRole("textbox", { name: ar.Session.ask.label })).toBeTruthy();
      expect(micButton()).toBeTruthy();
      expect(track.live).toBe(false);
      expect(made[0]?.sent ?? []).toEqual([]);
      /* the failure goes once the student starts typing; a typed question still works */
      await userEvent.type(screen.getByRole("textbox", { name: ar.Session.ask.label }), "سؤال");
      expect(status().textContent).not.toBe(message);
      await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.send }));
      await waitFor(() => expect(made[0]!.sent).toHaveLength(1));
      expect(made[0]!.sent[0]!.message).toMatchObject({ type: "send", text: "سؤال" });
    });

    it("shows the link's failure when the tutor cannot be reached, and stops the capture", async () => {
      tutor.dispatch.mockResolvedValueOnce({ kind: "closed" });
      await openTopic();
      await userEvent.click(micButton());
      await waitFor(() => expect(status().textContent).toBe(ar.Session.ask.failed.closed));
      expect(track.stopped).toBe(true);
    });

    it("stops the mic and ends the question when the student goes on with Continue", async () => {
      const fake = await openTopic();
      await userEvent.click(micButton());
      await screen.findByRole("button", { name: ar.Session.ask.voice.send });
      fake.emit(topicSnapshot());
      /* the core's own cancel arrives as an event */
      fake.emitEvent({ type: "ask", message: { type: "cancel", turn: 1 } });
      await waitFor(() => expect(screen.getByRole("textbox", { name: ar.Session.ask.label })).toBeTruthy());
      expect(track.stopped).toBe(true);
    });

    it("stops the capture when the student leaves", async () => {
      const { view } = await openTopic();
      await userEvent.click(micButton());
      await screen.findByRole("button", { name: ar.Session.ask.voice.send });
      view.unmount();
      expect(track.stopped).toBe(true);
    });

    it("mutes the agent's answer at once on the press during an answer", async () => {
      await openTopic();
      await userEvent.type(screen.getByRole("textbox", { name: ar.Session.ask.label }), "سؤال");
      await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.send }));
      await waitFor(() => expect(made[0]!.sent).toHaveLength(1));
      act(() => made[0]!.events.onTutor({ type: "answer_started", turn: 1, answer: "a1", left: 8 }));
      act(() => audios[0]!.onended?.());
      await waitFor(() => expect(made[0]!.silenced).toBe(false));
      await userEvent.click(micButton());
      expect(made[0]!.silenced).toBe(true);
    });
  });
});

describe("Session time", () => {
  const mountPlaying = async (counted = 0) => {
    const fake = fakeSession();
    fake.session.takeCountedSeconds.mockReturnValue(counted);
    vi.mocked(startPlayback).mockReturnValue(fake.session);
    const view = mount();
    await open();
    await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
    return { ...fake, ...view };
  };
  const onEvent = () => vi.mocked(startPlayback).mock.calls[0][1].onEvent as (e: SessionEvent) => void;

  it("beats every 30 s with the core's counted seconds, hands the reply to the core, and stops when the screen closes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const { session, unmount } = await mountPlaying(29);
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      expect(timeClient.heartbeat).toHaveBeenCalledExactlyOnceWith("s1", 29, { keepalive: false });
      expect(session.reportHeartbeat).toHaveBeenCalledExactlyOnceWith({ state: "open" });
      unmount();
      await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
      /* No periodic heartbeat after closing: only the last exit heartbeat (keepalive) follows */
      const periodic = (timeClient.heartbeat.mock.calls as unknown as [string, number, { keepalive: boolean }][]).filter((call) => !call[2].keepalive);
      expect(periodic).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves the end's Resume point and ends the Session with the core's reason, and shows the ended state with the way back", async () => {
    const { emit } = await mountPlaying(3);
    const resume = { lesson: "l1", topic: "t2", finished: false };
    /* Like the real core: `ended` is set before the `end` event is emitted */
    emit(snapshot({ ended: "idle" }));
    act(() => onEvent()({ type: "end", reason: "idle", resume }));

    await waitFor(() => expect(timeClient.end).toHaveBeenCalledExactlyOnceWith("s1", "idle"));
    expect(timeClient.heartbeat).toHaveBeenLastCalledWith("s1", 3, { keepalive: true });
    expect(vi.mocked(fetch).mock.calls.map(([url, init]) => [url, init?.method, init?.body])).toContainEqual([
      "/api/v1/me/progress/calc/3", "PUT", JSON.stringify(resume),
    ]);
    expect(screen.getByText(ar.Session.ended.idle.title)).toBeTruthy();
    expect(screen.queryByRole("button", { name: ar.Session.begin })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: ar.Session.backCourse }));
    expect(router.push).toHaveBeenCalledWith("/c/calc");
    expect(timeClient.end).toHaveBeenCalledOnce();
  });

  it("ends an idle Session as idle", async () => {
    const { emit } = await mountPlaying();
    emit(snapshot({ ended: "idle" }));
    act(() => onEvent()({ type: "end", reason: "idle", resume: null }));
    await waitFor(() => expect(timeClient.end).toHaveBeenCalledExactlyOnceWith("s1", "idle"));
  });

  it.each(["superseded", "closed"] as const)("shows a note and the way back when the backend says %s, without calling end", async (reason) => {
    const { session, emit } = await mountPlaying();
    session.reportHeartbeat.mockImplementation((reply) => { emit(snapshot({ ended: reply.state as "superseded" | "closed" })); });
    timeClient.heartbeat.mockResolvedValueOnce({ kind: "reply", reply: { state: reason } });
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(await screen.findByText(ar.Session.ended[reason].title)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: ar.Session.backCourse }));
    expect(router.push).toHaveBeenCalledWith("/c/calc");
    expect(timeClient.end).not.toHaveBeenCalled();
  });

  it("sends the student to sign-in when a heartbeat says the sign-in expired", async () => {
    await mountPlaying();
    timeClient.heartbeat.mockResolvedValueOnce({ kind: "signed-out" });
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/sign-in?${new URLSearchParams({ next: "/session/calc/3" })}`));
  });

  it("sends the last heartbeat and end student when the student leaves by the exit button", async () => {
    await mountPlaying(8);
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.end }));
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.endSession.confirm }));
    expect(router.push).toHaveBeenCalledWith("/c/calc");
    await waitFor(() => expect(timeClient.end).toHaveBeenCalledExactlyOnceWith("s1", "student"));
    expect(timeClient.heartbeat).toHaveBeenLastCalledWith("s1", 8, { keepalive: true });
  });

  it("ends as student when the screen is left without a button (back in the browser)", async () => {
    const { unmount } = await mountPlaying();
    unmount();
    await waitFor(() => expect(timeClient.end).toHaveBeenCalledExactlyOnceWith("s1", "student"));
  });

  it("sends one more heartbeat when the page is hidden, and no end", async () => {
    await mountPlaying(5);
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    await waitFor(() => expect(timeClient.heartbeat).toHaveBeenCalledExactlyOnceWith("s1", 5, { keepalive: true }));
    expect(timeClient.end).not.toHaveBeenCalled();
  });
});

describe("outcomes that are not a Session", () => {
  it("returns the student to the course page when the Plan does not open the Chapter, and plays nothing", async () => {
    vi.mocked(openSession).mockResolvedValue({ kind: "locked" });
    mount();
    await open();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/c/calc"));
    expect(startPlayback).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("sends an expired sign-in to sign-in and back to this Chapter, not into the retry loop", async () => {
    vi.mocked(openSession).mockResolvedValue({ kind: "signed-out" });
    mount();
    await open();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/sign-in?${new URLSearchParams({ next: "/session/calc/3" })}`));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(startPlayback).not.toHaveBeenCalled();
  });

  it("re-reads the page when the Enrollment or publication changed", async () => {
    vi.mocked(openSession).mockResolvedValue({ kind: "not-allowed" });
    mount();
    await open();
    await waitFor(() => expect(router.refresh).toHaveBeenCalledOnce());
  });

  it("shows coming soon and opens no Session when the Chapter has no base content", async () => {
    vi.mocked(loadChapterFiles).mockRejectedValue(new ContentNotFoundError("chapter.json"));
    mount();
    await open();
    expect(await screen.findByText(ar.Session.comingSoonTitle)).toBeTruthy();
    expect(openSession).not.toHaveBeenCalled();
  });

  it("offers a retry when the content or the Session cannot be reached", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(openSession).mockResolvedValue({ kind: "failed" });
    mount();
    await open();
    expect((await screen.findByRole("alert")).textContent).toBe(ar.Session.connectionFailed);
    expect(screen.getByRole("button", { name: ar.Session.retry })).toBeTruthy();
    expect(startPlayback).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("shows no language choice and opens in that language when the Chapter offers one, whatever the interface and the stored choice", async () => {
    localStorage.setItem("becan:explanation-language", "English");
    vi.mocked(openSession).mockResolvedValue({ kind: "failed" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    mount("en", ["Arabic"]);
    expect(screen.queryByRole("group", { name: en.Session.explanationLanguage })).toBeNull();
    expect(screen.queryByRole("button", { name: "English" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: en.Session.open }));
    await waitFor(() => expect(openSession).toHaveBeenCalledOnce());
    expect(vi.mocked(openSession).mock.calls[0]![0]).toMatchObject({ language: "Arabic" });
    /* What is imposed on this chapter does not touch what the student chose */
    expect(localStorage.getItem("becan:explanation-language")).toBe("English");
  });

  it("opens in English alone when that is all the Chapter offers, in the Arabic interface", async () => {
    vi.mocked(openSession).mockResolvedValue({ kind: "failed" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    mount("ar", ["English"]);
    expect(screen.queryByRole("group", { name: ar.Session.explanationLanguage })).toBeNull();
    await open();
    await waitFor(() => expect(openSession).toHaveBeenCalledOnce());
    expect(vi.mocked(openSession).mock.calls[0]![0]).toMatchObject({ language: "English" });
  });

  it("keeps the language choice and the stored choice when the Chapter offers two", async () => {
    localStorage.setItem("becan:explanation-language", "English");
    vi.mocked(openSession).mockResolvedValue({ kind: "failed" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    mount("ar");
    expect(screen.getByRole("group", { name: ar.Session.explanationLanguage })).toBeTruthy();
    expect(screen.getByRole("button", { name: "English" }).getAttribute("aria-pressed")).toBe("true");
    await open();
    await waitFor(() => expect(openSession).toHaveBeenCalledOnce());
    expect(vi.mocked(openSession).mock.calls[0]![0]).toMatchObject({ language: "English" });
  });

  it("asks to reload, with no Session and nothing in the way of the next press, when the backend says the language is not available", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(openSession).mockResolvedValue({ kind: "language-not-available" });
    mount();
    await open();
    expect((await screen.findByRole("alert")).textContent).toBe(ar.Session.connectionFailed);
    expect(startPlayback).not.toHaveBeenCalled();
    expect(reloadPage).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: ar.Session.retry }));
    expect(reloadPage).toHaveBeenCalledOnce();
    expect(openSession).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it("keeps the explanation language the student chose when a retry is needed", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(loadChapterFiles).mockRejectedValueOnce(new Error("network"));
    mount("ar");
    await userEvent.click(screen.getByRole("button", { name: "English" }));
    await open();
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "English" }).getAttribute("aria-pressed")).toBe("true");
    error.mockRestore();
  });
});

/** A manual `requestIdleCallback`: what is registered does not run until the test says the browser is idle */
function stubIdle() {
  const queue = new Map<number, () => void>();
  let next = 0;
  vi.stubGlobal("requestIdleCallback", (task: () => void) => { queue.set(++next, task); return next; });
  vi.stubGlobal("cancelIdleCallback", (handle: number) => { queue.delete(handle); });
  return { pending: () => queue.size, run: () => { for (const [handle, task] of [...queue]) { queue.delete(handle); task(); } } };
}
const setSaveData = (value: boolean | undefined) => {
  Object.defineProperty(navigator, "connection", { configurable: true, value: value === undefined ? undefined : { saveData: value } });
};

describe("warming before the click", () => {
  afterEach(() => { setSaveData(undefined); });
  const sessionRequests = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes("/sessions"));

  it("warms the chapter, the engine and the fonts when the browser is idle, and never opens a Session by itself", () => {
    const idle = stubIdle();
    mount();
    expect(warmChapterFiles).not.toHaveBeenCalled();
    idle.run();
    expect(warmChapterFiles).toHaveBeenCalledExactlyOnceWith({ json: "/cdn", media: "https://cdn.example.com" }, "calc", 3);
    expect(openSession).not.toHaveBeenCalled();
    expect(loadChapterFiles).not.toHaveBeenCalled();
    expect(sessionRequests()).toHaveLength(0);
  });

  it("does not warm when the browser asks to save data", () => {
    const idle = stubIdle();
    setSaveData(true);
    mount();
    expect(idle.pending()).toBe(0);
    idle.run();
    expect(warmChapterFiles).not.toHaveBeenCalled();
  });

  it("warms when data saving is off or unreported", () => {
    const idle = stubIdle();
    setSaveData(false);
    mount();
    idle.run();
    expect(warmChapterFiles).toHaveBeenCalledOnce();
  });

  it("does not warm once opening has started, and the click still loads and opens the Session", async () => {
    const idle = stubIdle();
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    mount();
    await open();
    idle.run();
    expect(warmChapterFiles).not.toHaveBeenCalled();
    await waitFor(() => expect(session.greet).toHaveBeenCalledOnce());
    expect(loadChapterFiles).toHaveBeenCalledOnce();
    expect(openSession).toHaveBeenCalledOnce();
  });

  it("drops the warm when the screen goes away before the browser is idle", () => {
    const idle = stubIdle();
    mount().unmount();
    idle.run();
    expect(warmChapterFiles).not.toHaveBeenCalled();
  });

  it("opens exactly as before whether the warm finished, is in flight or failed (the click only awaits the loader)", async () => {
    const idle = stubIdle();
    vi.mocked(warmChapterFiles).mockImplementation(() => { throw new Error("must not matter"); });
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    mount();
    expect(() => idle.run()).toThrow("must not matter");
    await open();
    await waitFor(() => expect(session.greet).toHaveBeenCalledOnce());
    vi.mocked(warmChapterFiles).mockReset();
  });

  it("sends POST /sessions only after the files have loaded, on the click", async () => {
    const idle = stubIdle();
    let finishLoading!: (value: typeof loaded) => void;
    vi.mocked(loadChapterFiles).mockReturnValue(new Promise((resolve) => { finishLoading = resolve; }));
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    mount();
    idle.run();
    expect(openSession).not.toHaveBeenCalled();
    await open();
    expect(openSession).not.toHaveBeenCalled();
    finishLoading(loaded);
    await waitFor(() => expect(openSession).toHaveBeenCalledOnce());
  });
});

/* What the screen and the files share: the real `createChapterFiles` behind `warmChapterFiles` and `loadChapterFiles` (not mocked), a fake stage with a promise
   the test controls, and the real `loadChapter` over a fetch that honors the abort signal. `POST /sessions` is `openSession`, and its order is recorded. */
describe("what the warm and the click share, with the real files", () => {
  afterEach(() => { vi.useRealTimers(); setSaveData(undefined); vi.mocked(startPlayback).mockReset(); });
  const chapterJson = { format: 3, course_id: "calc", chapter_id: "ch_3", lessons: [] };
  const chunkError = () => Object.assign(new Error("Failed to load chunk"), { name: "ChunkLoadError" });

  function rigFiles() {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const timeline: string[] = [];
    const engine = (() => {
      let resolve!: (value: unknown) => void, reject!: (error: unknown) => void;
      const promise = new Promise<unknown>((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    })();
    const stage = { STAGE_W: 1000, STAGE_H: 750, loadStageFonts: vi.fn(async () => {}) };
    const importStage = vi.fn(() => { timeline.push("import"); return engine.promise; });
    const responders: Array<() => void> = [];
    const fetchImpl = vi.fn((_input: unknown, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      timeline.push("fetch");
      const signal = init!.signal!;
      signal.addEventListener("abort", () => reject(signal.reason));
      responders.push(() => resolve(new Response(JSON.stringify(chapterJson), { status: 200 })));
    }));
    const files = createChapterFiles({ importStage: importStage as never, importPlayer: () => import("@becan/player"), fontsUrl: "/stage-fonts/", fetchImpl: fetchImpl as never });
    vi.mocked(warmChapterFiles).mockImplementation(files.warm);
    vi.mocked(loadChapterFiles).mockImplementation(async (...args) => {
      const result = await files.load(...args);
      timeline.push("content");
      return result;
    });
    vi.mocked(openSession).mockImplementation(async () => { timeline.push("post"); return { kind: "opened", session: opened }; });
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    return { timeline, engine, stage, importStage, fetchImpl, responders, session };
  }
  const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const press = () => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^(${ar.Session.open}|${ar.Session.retry})$`) }));
  const posts = (timeline: string[]) => timeline.filter((x) => x === "post").length;

  it("warm in flight, then the click: one import and one fetch for both, and the POST only after the content", async () => {
    const r = rigFiles();
    const idle = stubIdle();
    mount();
    idle.run();
    await tick(1_000);
    expect([...r.timeline].sort()).toEqual(["fetch", "import"]);
    expect(posts(r.timeline)).toBe(0);

    press();
    await tick(1_000);
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(r.fetchImpl).toHaveBeenCalledOnce();
    expect(posts(r.timeline)).toBe(0);

    r.responders[0]();
    r.engine.resolve(r.stage);
    await tick(0);
    await tick(10);
    expect(r.session.greet).toHaveBeenCalledOnce();
    expect([...r.timeline].sort()).toEqual(["content", "fetch", "import", "post"]);
    expect(r.timeline.indexOf("content")).toBeLessThan(r.timeline.indexOf("post"));
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(r.fetchImpl).toHaveBeenCalledOnce();
  });

  it("warm finished long before the click: nothing more is fetched, and no POST happens until the click", async () => {
    const r = rigFiles();
    const idle = stubIdle();
    mount();
    idle.run();
    await tick(100);
    r.responders[0]();
    r.engine.resolve(r.stage);
    await tick(20_000);
    expect(posts(r.timeline)).toBe(0);
    expect(vi.mocked(loadChapterFiles)).not.toHaveBeenCalled();

    press();
    await tick(0);
    await tick(10);
    expect(r.session.greet).toHaveBeenCalledOnce();
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(r.fetchImpl).toHaveBeenCalledOnce();
    expect(r.timeline.slice(-2)).toEqual(["content", "post"]);
    expect(posts(r.timeline)).toBe(1);
  });

  it("warm failed because the runtime gave up on the chunk: the press reloads the page at once, with no second import and no POST", async () => {
    const r = rigFiles();
    const idle = stubIdle();
    mount();
    idle.run();
    r.engine.reject(chunkError());
    await tick(1_000);
    expect(reloadPage).not.toHaveBeenCalled();

    press();
    await tick(0);
    expect(reloadPage).toHaveBeenCalledOnce();
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(posts(r.timeline)).toBe(0);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("warm stalled, then the click: the click's chapter.json gets its own fetch and time, and the engine's download is rejoined, not restarted", async () => {
    const r = rigFiles();
    const idle = stubIdle();
    mount();
    idle.run();
    await tick(DEFAULT_JSON_LOAD_TIMEOUT_MS - 1_000);
    press();
    await tick(1_000);
    expect(r.fetchImpl).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
    await tick(DEFAULT_JSON_LOAD_TIMEOUT_MS - 2_000);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(posts(r.timeline)).toBe(0);

    r.responders[1]();
    r.engine.resolve(r.stage);
    await tick(0);
    await tick(10);
    expect(r.session.greet).toHaveBeenCalledOnce();
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(posts(r.timeline)).toBe(1);
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it("an engine that stays slow: the first try ends in the failure state, the retry rejoins the same import and opens, and only one POST is sent", async () => {
    const r = rigFiles();
    const idle = stubIdle();
    mount();
    idle.run();
    await tick(100);
    r.responders[0]();
    press();
    await tick(TIMEOUTS_MS.engine + 1);
    expect(screen.getByRole("alert").textContent).toBe(ar.Session.connectionFailed);
    expect(posts(r.timeline)).toBe(0);

    press();
    await tick(1_000);
    r.responders[1]?.();
    r.engine.resolve(r.stage);
    await tick(0);
    await tick(10);
    expect(r.session.greet).toHaveBeenCalledOnce();
    expect(r.importStage).toHaveBeenCalledOnce();
    expect(reloadPage).not.toHaveBeenCalled();
    expect(posts(r.timeline)).toBe(1);
  });

  it("a second stall in a row: the failure state shows, and the press after it reloads", async () => {
    const r = rigFiles();
    const idle = stubIdle();
    mount();
    idle.run();
    await tick(100);
    r.responders[0]();
    press();
    await tick(TIMEOUTS_MS.engine + 1);
    expect(screen.getByRole("alert")).toBeTruthy();
    press();
    await tick(100);
    r.responders[1]();
    await tick(TIMEOUTS_MS.engine + 1);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(reloadPage).not.toHaveBeenCalled();
    press();
    expect(reloadPage).toHaveBeenCalledOnce();
    expect(posts(r.timeline)).toBe(0);
  });

  it("no warm at all (data saving): the click alone fetches once, imports once, and POSTs once after the content", async () => {
    const r = rigFiles();
    setSaveData(true);
    const idle = stubIdle();
    mount();
    idle.run();
    await tick(5_000);
    expect(r.timeline).toEqual([]);

    press();
    await tick(100);
    r.responders[0]();
    r.engine.resolve(r.stage);
    await tick(0);
    await tick(10);
    expect(r.session.greet).toHaveBeenCalledOnce();
    expect(r.timeline.filter((x) => x === "import")).toHaveLength(1);
    expect(r.timeline.filter((x) => x === "fetch")).toHaveLength(1);
    expect(r.timeline.slice(-2)).toEqual(["content", "post"]);
  });
});

describe("when opening stalls or fails", () => {
  beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); Object.defineProperty(navigator, "onLine", { configurable: true, value: true }); });

  it.each(["json", "openSession"] as const)("lands in the failure state when the %s step times out, and the retry opens the Session", async (step) => {
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    if (step === "json") vi.mocked(loadChapterFiles).mockRejectedValueOnce(new LoadTimeoutError("json", "/cdn/courses/calc/ch_3/base/chapter.json", DEFAULT_JSON_LOAD_TIMEOUT_MS));
    else vi.mocked(openSession).mockResolvedValueOnce({ kind: "failed" });
    mount();
    await open();
    expect((await screen.findByRole("alert")).textContent).toBe(ar.Session.connectionFailed);
    await userEvent.click(screen.getByRole("button", { name: ar.Session.retry }));
    await waitFor(() => expect(session.greet).toHaveBeenCalledOnce());
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it.each(["engine", "fonts"] as const)("tries in place after one stalled %s, since a slow download still arrives and a reload would throw it away", async (step) => {
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    vi.mocked(loadChapterFiles).mockRejectedValueOnce(new StepTimeoutError(step, 1));
    mount();
    await open();
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: ar.Session.retry }));
    await waitFor(() => expect(session.greet).toHaveBeenCalledOnce());
    expect(reloadPage).not.toHaveBeenCalled();
    expect(loadChapterFiles).toHaveBeenCalledTimes(2);
  });

  it.each(["engine", "fonts"] as const)("reloads the page on the retry after a second stalled %s in a row, once it has said so", async (step) => {
    vi.mocked(loadChapterFiles).mockRejectedValueOnce(new StepTimeoutError(step, 1, true));
    mount();
    await open();
    expect((await screen.findByRole("alert")).textContent).toBe(ar.Session.connectionFailed);
    expect(reloadPage).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: ar.Session.retry }));
    expect(reloadPage).toHaveBeenCalledOnce();
    expect(loadChapterFiles).toHaveBeenCalledOnce();
    expect(openSession).not.toHaveBeenCalled();
  });

  it("reloads on the press itself when the runtime gave up on a chunk, with no failure first and no POST /sessions", async () => {
    vi.mocked(loadChapterFiles).mockRejectedValueOnce(Object.assign(new Error("Failed to load chunk"), { name: "ChunkLoadError" }));
    mount();
    await open();
    await waitFor(() => expect(reloadPage).toHaveBeenCalledOnce());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(openSession).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("does not reload on its own when the page loads again: nothing opens until the student presses", async () => {
    vi.mocked(loadChapterFiles).mockRejectedValueOnce(Object.assign(new Error("Failed to load chunk"), { name: "ChunkLoadError" }));
    mount();
    await open();
    await waitFor(() => expect(reloadPage).toHaveBeenCalledOnce());
    cleanup();
    vi.mocked(loadChapterFiles).mockClear();
    vi.mocked(reloadPage).mockClear();
    mount();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(loadChapterFiles).not.toHaveBeenCalled();
    expect(reloadPage).not.toHaveBeenCalled();
    expect(openSession).not.toHaveBeenCalled();
  });

  it("falls back to the failure state and reloads on the next press when a chunk failed while the browser is offline", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    vi.mocked(loadChapterFiles).mockRejectedValueOnce(Object.assign(new Error("Failed to load chunk"), { name: "ChunkLoadError" }));
    mount();
    await open();
    expect((await screen.findByRole("alert")).textContent).toBe(ar.Session.connectionFailed);
    expect(reloadPage).not.toHaveBeenCalled();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    await userEvent.click(screen.getByRole("button", { name: ar.Session.retry }));
    expect(reloadPage).toHaveBeenCalledOnce();
    expect(openSession).not.toHaveBeenCalled();
  });

  it("tries in place instead of reloading when the browser is offline, where a reload would lose the page", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    vi.mocked(loadChapterFiles).mockRejectedValueOnce(new StepTimeoutError("engine", 1, true));
    mount();
    await open();
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: ar.Session.retry }));
    expect(reloadPage).not.toHaveBeenCalled();
    await waitFor(() => expect(session.greet).toHaveBeenCalledOnce());
  });

  it("forgets the reload once a try in place has been made", async () => {
    vi.mocked(loadChapterFiles).mockRejectedValueOnce(new StepTimeoutError("engine", 1, true)).mockRejectedValueOnce(new Error("network"));
    mount();
    await open();
    await screen.findByRole("alert");
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    await userEvent.click(screen.getByRole("button", { name: ar.Session.retry }));
    await waitFor(() => expect(loadChapterFiles).toHaveBeenCalledTimes(2));
    await screen.findByRole("alert");
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    await userEvent.click(screen.getByRole("button", { name: ar.Session.retry }));
    expect(reloadPage).not.toHaveBeenCalled();
    await waitFor(() => expect(loadChapterFiles).toHaveBeenCalledTimes(3));
  });
});

describe("the cut bar when the network returns", () => {
  /* What remains of `mockReturnValueOnce` leaks into the next test */
  afterEach(() => { vi.mocked(startPlayback).mockReset(); });
  async function cutSession() {
    const first = fakeSession(), second = fakeSession();
    vi.mocked(startPlayback).mockReturnValueOnce(first.session).mockReturnValueOnce(second.session).mockReturnValue(fakeSession().session);
    mount();
    await open();
    await waitFor(() => expect(first.session.greet).toHaveBeenCalled());
    return { first, second };
  }
  const online = () => act(() => { window.dispatchEvent(new Event("online")); });

  it("presses Retry once on `online`, rebuilding the core at the same place and without a second POST /sessions", async () => {
    const { first, second } = await cutSession();
    first.emit(snapshot({ error: "audio failed" }));
    await screen.findByRole("button", { name: ar.Session.retry });
    online();
    await waitFor(() => expect(second.session.greet).toHaveBeenCalledOnce());
    expect(first.session.dispose).toHaveBeenCalledOnce();
    expect(startPlayback).toHaveBeenCalledTimes(2);
    expect(openSession).toHaveBeenCalledOnce();
  });

  it("does nothing on `online` when the screen is not cut", async () => {
    const { first } = await cutSession();
    first.emit(snapshot());
    online();
    online();
    expect(startPlayback).toHaveBeenCalledOnce();
  });

  it("leaves the manual button when the automatic attempt fails, and does not loop", async () => {
    const { first, second } = await cutSession();
    first.emit(snapshot({ error: "audio failed" }));
    await screen.findByRole("button", { name: ar.Session.retry });
    online();
    await waitFor(() => expect(second.session.greet).toHaveBeenCalledOnce());
    second.emit(snapshot({ error: "still down" }));
    const button = await screen.findByRole("button", { name: ar.Session.retry });
    online();
    expect(startPlayback).toHaveBeenCalledTimes(2);
    await userEvent.click(button);
    await waitFor(() => expect(startPlayback).toHaveBeenCalledTimes(3));
  });

  it("also retries once when the tab becomes visible again while cut", async () => {
    const { first, second } = await cutSession();
    first.emit(snapshot({ error: "audio failed" }));
    await screen.findByRole("button", { name: ar.Session.retry });
    act(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(startPlayback).toHaveBeenCalledOnce();
    act(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(second.session.greet).toHaveBeenCalledOnce());
    expect(startPlayback).toHaveBeenCalledTimes(2);
  });

  it("does not rebuild the core on its own while a Discussion is open, so a Live answer is not cut off; the manual button still does", async () => {
    const { first, second } = await cutSession();
    first.emit(snapshot({ error: "audio failed", discussion: { opened: "base", turns: 1 } }));
    const button = await screen.findByRole("button", { name: ar.Session.retry });
    online();
    act(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(first.session.dispose).not.toHaveBeenCalled();
    expect(startPlayback).toHaveBeenCalledOnce();
    await userEvent.click(button);
    await waitFor(() => expect(second.session.greet).toHaveBeenCalledOnce());
    expect(first.session.dispose).toHaveBeenCalledOnce();
  });

  it("adds no delayed attempt when the Discussion ends while still cut: the bar keeps its manual button", async () => {
    const { first } = await cutSession();
    first.emit(snapshot({ error: "audio failed", discussion: { opened: "base", turns: 1 } }));
    await screen.findByRole("button", { name: ar.Session.retry });
    online();
    first.emit(snapshot({ error: "audio failed", discussion: null }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(startPlayback).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: ar.Session.retry })).toBeTruthy();
  });
});


describe("the first-time tour", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  });

  async function openGreeting() {
    const fake = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(fake.session);
    const view = mount();
    await open();
    await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
    fake.emit(snapshot());
    return { ...fake, view };
  }

  it("shows over the Greeting once the controls are there, without pausing, tapping, asking or calling the tutor, and is gone for good after Done", async () => {
    const { session, view } = await openGreeting();
    expect(await screen.findByRole("heading", { name: ar.Session.tour.ask.title })).toBeTruthy();
    /* the Start button stays usable: the tour does not block the flow */
    expect(screen.getByRole("button", { name: ar.Session.begin })).toBeTruthy();

    for (const key of ["next", "next", "done"] as const) await userEvent.click(screen.getByRole("button", { name: ar.Session.tour[key] }));
    expect(screen.queryByRole("heading", { name: ar.Session.tour.pause.title })).toBeNull();

    expect(session.pause).not.toHaveBeenCalled();
    expect(session.handleTap).not.toHaveBeenCalled();
    expect(session.ask).not.toHaveBeenCalled();
    expect(session.start).not.toHaveBeenCalled();
    expect(tutor.dispatch).not.toHaveBeenCalled();
    expect(rooms.connect).not.toHaveBeenCalled();

    view.unmount();
    const again = await openGreeting();
    await screen.findByRole("button", { name: ar.Session.ask.open });
    expect(screen.queryByRole("dialog")).toBeNull();
    again.view.unmount();
  });

  it("does not wait for an Ask that cannot arrive: it shows when the room contract fails to load, with the reload offered beside it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    contract.fail = true;
    await openGreeting();
    expect(await screen.findByRole("heading", { name: ar.Session.tour.ask.title })).toBeTruthy();
    expect(screen.getByText(ar.Session.connectionFailed)).toBeTruthy();
  });

  it("keeps the Session usable while it is open: Start works from the Greeting", async () => {
    const { session } = await openGreeting();
    await screen.findByRole("heading", { name: ar.Session.tour.ask.title });
    await userEvent.click(screen.getByRole("button", { name: ar.Session.begin }));
    expect(session.start).toHaveBeenCalledOnce();
  });
});

describe("code that loads late and fails to load", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("says so when the room contract does not load: the connection-failed message and a reload button, and the page reloads only on the click", async () => {
    contract.fail = true;
    const fake = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(fake.session);
    mount();
    await open();
    await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
    fake.emit(snapshot());
    expect(await screen.findByText(ar.Session.connectionFailed)).toBeTruthy();
    /* Ask stays off for the Session: nothing is silently disabled */
    expect((screen.getByRole("button", { name: ar.Session.ask.open }) as HTMLButtonElement).disabled).toBe(true);
    expect(reloadPage).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: ar.Session.retry }));
    expect(reloadPage).toHaveBeenCalledOnce();
    expect(fake.session.dispose).not.toHaveBeenCalled();
  });

  it("says so when livekit-client does not load on the first Ask, and reloads only on the click", async () => {
    rooms.connect.mockRejectedValue(new LateLoadError("livekit-client"));
    const fake = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(fake.session);
    mount("en");
    await userEvent.click(screen.getByRole("button", { name: en.Session.open }));
    await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
    fake.emit(snapshot({ phase: "topic", lesson: "one", topic: "a", manifest: lessonFile("one", ["a", "b"]) as never }));
    await userEvent.click(await screen.findByRole("button", { name: en.Session.ask.open }));
    await userEvent.click(await screen.findByRole("textbox", { name: en.Session.ask.label }));
    expect(await screen.findByText(en.Session.connectionFailed)).toBeTruthy();
    expect(reloadPage).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: en.Session.retry }));
    expect(reloadPage).toHaveBeenCalledOnce();
  });
});

describe("the classic layout around the Stage", () => {
  async function playing(locale: "ar" | "en" = "en") {
    const fake = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(fake.session);
    const view = mount(locale);
    await userEvent.click(screen.getByRole("button", { name: (locale === "ar" ? ar : en).Session.open }));
    await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
    return { ...fake, view };
  }
  const inTopic = (over: Partial<SessionSnapshot> = {}) =>
    snapshot({ phase: "topic", lesson: "one", topic: "a", manifest: lessonFile("one", ["a", "b"]) as never, ...over });

  it("shows the source page beside the Stage from the Chapter's base folder, follows the core's page, and keeps it while the core loads", async () => {
    const { emit } = await playing();
    expect(screen.getByText(en.Session.Slides.none)).toBeTruthy();
    emit(inTopic({ slide: { file: "revenue.pdf", page: 3 } }));
    expect((await screen.findByTestId("slides-pdf")).textContent).toBe("/cdn/courses/calc/ch_3/base/sources/revenue.pdf#3");
    emit(inTopic({ slide: { file: "revenue.pdf", page: 7 } }));
    expect(screen.getByTestId("slides-pdf").textContent).toBe("/cdn/courses/calc/ch_3/base/sources/revenue.pdf#7");
    /* A jump loads its lesson: no flash of the «لا سلايدات» (No slides) message */
    emit(inTopic({ loading: true, slide: null }));
    expect(screen.getByTestId("slides-pdf").textContent).toBe("/cdn/courses/calc/ch_3/base/sources/revenue.pdf#7");
    /* A topic with no source: the quiet message */
    emit(inTopic({ slide: null }));
    expect(screen.queryByTestId("slides-pdf")).toBeNull();
    expect(screen.getByText(en.Session.Slides.none)).toBeTruthy();
  });

  describe("Explain slide", () => {
    /* Lesson one (current) explains pages 1–2 for a and page 3 for b, and lesson two (fetched) explains pages 3–4 for x */
    const deck = (...pages: number[]) => [{ file: "revenue.pdf", pages }];
    beforeEach(() => {
      taughtSlides["one/a"] = deck(1, 2);
      taughtSlides["one/b"] = deck(3);
      taughtSlides["two/x"] = deck(3, 4);
    });
    const slideOn = (page: number) => inTopic({ slide: { file: "revenue.pdf", page } });

    it("resolves each page to the first Topic that teaches it, and not to the Topic that is playing or to untaught pages", async () => {
      let arrive!: () => void;
      const gate = new Promise<void>((resolve) => { arrive = resolve; });
      (loaded as unknown as { player: { loadLesson: Mock } }).player.loadLesson.mockImplementationOnce(async (loader: { lesson: string }) => {
        await gate;
        return lessonFile(loader.lesson, ["x", "y"]);
      });
      const { emit } = await playing();
      emit(slideOn(3));
      await screen.findByTestId("slides-pdf");
      /* The second lesson's topics have not arrived yet: no button even if the first topic is in the current lesson */
      expect(screen.queryByTestId("explain-3")).toBeNull();
      await act(async () => { arrive(); });
      expect((await screen.findByTestId("explain-3")).textContent).toBe("one/b/Topic b");
      expect(screen.getByTestId("explain-4").textContent).toBe("two/x/Topic x");
      expect(screen.queryByTestId("explain-1")).toBeNull();
      expect(screen.queryByTestId("explain-2")).toBeNull();
      expect(screen.queryByTestId("explain-9")).toBeNull();
    });

    it("gives the title in the Explanation language", async () => {
      const { emit } = await playing("ar");
      emit(slideOn(3));
      expect((await screen.findByTestId("explain-3")).textContent).toBe("one/b/موضوع b");
    });

    it("hides the Slides of the Topic that plays next once it is playing", async () => {
      const { emit } = await playing();
      emit(slideOn(3));
      await screen.findByTestId("explain-3");
      emit(inTopic({ topic: "b", slide: { file: "revenue.pdf", page: 3 } }));
      expect(screen.queryByTestId("explain-3")).toBeNull();
      expect((await screen.findByTestId("explain-1")).textContent).toBe("one/a/Topic a");
    });

    it("Jumps like the outline does, and says so in the bar when the core refuses", async () => {
      const { session, emit } = await playing();
      emit(slideOn(3));
      await userEvent.click(await screen.findByTestId("explain-4"));
      expect(session.jump).toHaveBeenCalledExactlyOnceWith({ lesson: "two", topic: "x" });
      expect(screen.queryByRole("alert")).toBeNull();
      session.jump.mockRejectedValueOnce(new Error("NotInChapter"));
      await userEvent.click(screen.getByTestId("explain-4"));
      expect((await screen.findByRole("alert")).textContent).toBe(en.Session.jumpFailed);
    });
  });

  it.each(Object.keys(LAYOUT_MEDIA) as LayoutClass[])("has the slides with no button to hide or show them in %s", async (layout) => {
    stubLayout(layout);
    const { emit } = await playing();
    emit(inTopic({ slide: { file: "revenue.pdf", page: 3 } }));
    expect((await screen.findByTestId("slides-pdf")).closest("[inert]")).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Show|Hide)? ?slides$/i })).toBeNull();
  });

  it("keeps the same Stage and the same slides viewer when the window changes layout, and turning a phone is not the full-screen board", async () => {
    const viewport = stubLayout("phone");
    const { emit, view, session } = await playing();
    emit(inTopic({ slide: { file: "revenue.pdf", page: 3 } }));
    const slides = await screen.findByTestId("slides-pdf");
    const svg = stageOf(view.container);
    for (const layout of ["phone-landscape", "short-phone", "tablet", "wide", "phone"] as const) {
      viewport.set(layout);
      expect(screen.getByTestId("slides-pdf")).toBe(slides);
      expect(stageOf(view.container)).toBe(svg);
      expect(screen.queryByRole("button", { name: en.Session.exitFullBoard })).toBeNull();
    }
    expect(session.dispose).not.toHaveBeenCalled();
  });

  it("has no spoken text on a phone, in full screen either, where entering it turns the phone on its side; a tablet keeps it", async () => {
    const said = inTopic({ playback: playbackSnapshot({ playing: true, positionMs: 2_000, sentence: { index: 0, text: "Cash is received in July." } as never }) });
    const viewport = stubLayout("phone");
    const { emit } = await playing();
    emit(said);
    await screen.findByRole("button", { name: en.Session.ask.open });
    expect(screen.queryByText("Cash is received in July.")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: en.Session.fullBoard }));
    viewport.set("phone-landscape");
    expect(screen.getByRole("button", { name: en.Session.exitFullBoard })).toBeTruthy();
    expect(screen.queryByText("Cash is received in July.")).toBeNull();
    viewport.set("wide");
    expect(screen.getByText("Cash is received in July.")).toBeTruthy();
  });

  it("gives the slides' place to the answers of a Checkpoint on an upright phone alone", async () => {
    const viewport = stubLayout("phone");
    const { emit } = await playing();
    const checkpoint = { type: "choice", attempt: 1, awaiting: true, disabled: [], field: null, typed: [], question: "?", choices: [{ key: "a", text: "A" }] };
    emit(inTopic({ phase: "checkpoint", slide: { file: "revenue.pdf", page: 3 }, playback: playbackSnapshot({ phase: "checkpoint", checkpoint } as never) }));
    expect((await screen.findByTestId("slides-pdf")).closest("[inert]")).not.toBeNull();
    expect(screen.getByText(en.Session.chooseAnswer)).toBeTruthy();
    for (const layout of ["tablet", "wide", "phone-landscape"] as const) {
      viewport.set(layout);
      expect(screen.getByTestId("slides-pdf").closest("[inert]")).toBeNull();
    }
  });

  it("opens the chat beside the Stage from the one Ask button and focuses the text box (the intent to ask), and Escape closes it back to the button", async () => {
    const { session, emit } = await playing();
    emit(inTopic());
    const chat = await screen.findByRole("button", { name: en.Session.ask.open });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(session.ask).not.toHaveBeenCalled();
    await userEvent.click(chat);
    const panel = screen.getByRole("region", { name: en.Session.chat });
    const box = within(panel).getByRole("textbox", { name: en.Session.ask.label });
    expect(document.activeElement).toBe(box);
    /* Focus on the box is the only intent: it pauses the explanation and readies the tutor */
    expect(session.ask).toHaveBeenCalledOnce();
    await waitFor(() => expect(tutor.dispatch).toHaveBeenCalledOnce());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: en.Session.chat })).toBeNull();
    expect(document.activeElement).toBe(chat);
    /* The chat is a permanent live region even if its panel is folded */
    expect(screen.getByRole("log", { name: en.Session.ask.transcript })).toBeTruthy();
  });

  it("toggles the panel closed when Ask is pressed again, and calls no one for a tap on the Stage", async () => {
    const { session, emit, view } = await playing();
    emit(inTopic());
    const chat = await screen.findByRole("button", { name: en.Session.ask.open });
    await userEvent.click(chat);
    expect(screen.getByRole("region", { name: en.Session.chat })).toBeTruthy();
    await userEvent.click(chat);
    expect(screen.queryByRole("region", { name: en.Session.chat })).toBeNull();
    expect(document.activeElement).toBe(chat);
    const before = tutor.dispatch.mock.calls.length;
    await userEvent.click(stageOf(view.container));
    expect(session.handleTap).toHaveBeenCalledOnce();
    expect(tutor.dispatch.mock.calls.length).toBe(before);
  });

  it("puts a mic button and Send beside the text box in the panel, with no mic in the bar", async () => {
    const { emit } = await playing();
    emit(inTopic());
    await userEvent.click(await screen.findByRole("button", { name: en.Session.ask.open }));
    const panel = screen.getByRole("region", { name: en.Session.chat });
    expect(within(panel).getByRole("button", { name: en.Session.ask.voice.ask })).toBeTruthy();
    expect(within(panel).getByRole("button", { name: en.Session.ask.send })).toBeTruthy();
    expect(within(screen.getByRole("group", { name: en.Session.controls })).queryByRole("button", { name: en.Session.ask.voice.ask })).toBeNull();
  });

  it("opens the chat by itself when the student taps a part of the Stage, and folds it when the Discussion ends", async () => {
    const { emit } = await playing();
    emit(inTopic());
    await screen.findByRole("button", { name: en.Session.ask.open });
    const chip = { id: "cp/b", chain: ["cp", "cp/b"], meaning: "choice", text: "Accrual basis" };
    emit(inTopic({ discussion: { opened: "base", turns: 0 }, chip }));
    const panel = await screen.findByRole("region", { name: en.Session.chat });
    expect(within(panel).getByText("Accrual basis")).toBeTruthy();
    expect(screen.getByRole("button", { name: en.Session.ask.open }).getAttribute("aria-pressed")).toBe("true");
    /* «كمّل» (Continue): the discussion ended so the panel folds */
    emit(inTopic({ discussion: null, chip: null }));
    expect(screen.queryByRole("region", { name: en.Session.chat })).toBeNull();
    expect(screen.getByRole("button", { name: en.Session.ask.open }).getAttribute("aria-pressed")).toBe("false");
  });

  it("gives focus to the bar's Ask button when a chat that opened by itself is closed, and drops the hidden chip", async () => {
    const { session, emit } = await playing();
    emit(inTopic());
    await screen.findByRole("button", { name: en.Session.ask.open });
    const chip = { id: "cp/b", chain: ["cp", "cp/b"], meaning: "choice", text: "Accrual basis" };
    emit(inTopic({ discussion: { opened: "base", turns: 0 }, chip }));
    const panel = await screen.findByRole("region", { name: en.Session.chat });
    within(panel).getByRole("button", { name: en.Session.closeChat }).focus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: en.Session.chat })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.ask.open }));
    /* A slide that is not visible is not sent with a later voice question */
    expect(session.removeChip).toHaveBeenCalledOnce();
  });

  it("keeps the typed draft when the chat is closed and opened again", async () => {
    const { emit } = await playing();
    emit(inTopic());
    const type = await screen.findByRole("button", { name: en.Session.ask.open });
    await userEvent.click(type);
    const box = screen.getByRole("textbox", { name: en.Session.ask.label });
    await userEvent.type(box, "What is accrual");
    await userEvent.click(screen.getByRole("button", { name: en.Session.closeChat }));
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(type);
    expect((screen.getByRole("textbox", { name: en.Session.ask.label }) as HTMLInputElement).value).toBe("What is accrual");
  });

  it("announces chat lines from one live region that outlives the panel; the visible transcript is not live", async () => {
    const { emit } = await playing();
    emit(inTopic());
    const log = await screen.findByRole("log", { name: en.Session.ask.transcript });
    expect(log.className).toContain("sr-only");
    await userEvent.click(screen.getByRole("button", { name: en.Session.ask.open }));
    const panel = screen.getByRole("region", { name: en.Session.chat });
    expect(panel.contains(log)).toBe(false);
    expect(panel.querySelector("[aria-live]")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: en.Session.closeChat }));
    expect(screen.getByRole("log", { name: en.Session.ask.transcript })).toBe(log);
  });

  it("covers the slides and the bar with the chat sheet on an upright screen while it is open, and brings them back after", async () => {
    const { emit } = await playing();
    emit(inTopic());
    expect(screen.getByText(en.Session.Slides.none).closest("[inert]")).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: en.Session.ask.open }));
    expect(screen.getByRole("region", { name: en.Session.chat })).toBeTruthy();
    /* What is under the board is out of focus and the accessibility tree while the sheet covers it */
    expect(screen.getByText(en.Session.Slides.none).closest("[inert]")).not.toBeNull();
    expect(screen.getByRole("group", { name: en.Session.controls }).closest("[inert]")).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: en.Session.closeChat }));
    expect(screen.getByText(en.Session.Slides.none).closest("[inert]")).toBeNull();
    expect(screen.getByRole("group", { name: en.Session.controls }).closest("[inert]")).toBeNull();
  });

  it("puts the chat over the slides on a wide screen, keeping the same viewer under it, and the bar still reachable", async () => {
    stubLayout("wide");
    const { emit } = await playing();
    emit(inTopic({ slide: { file: "revenue.pdf", page: 3 } }));
    const slides = await screen.findByTestId("slides-pdf");
    await userEvent.click(await screen.findByRole("button", { name: en.Session.ask.open }));
    expect(screen.getByRole("region", { name: en.Session.chat })).toBeTruthy();
    expect(screen.getByTestId("slides-pdf")).toBe(slides);
    expect(slides.closest("[inert]")).not.toBeNull();
    expect(screen.getByRole("group", { name: en.Session.controls }).closest("[inert]")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: en.Session.closeChat }));
    expect(screen.getByTestId("slides-pdf")).toBe(slides);
    expect(slides.closest("[inert]")).toBeNull();
  });

  it("closes the outline when the arrangement changes instead of reopening it in the other shape", async () => {
    const viewport = stubLayout("phone");
    const { emit } = await playing();
    emit(inTopic());
    await userEvent.click(await screen.findByRole("button", { name: en.Session.outline }));
    expect(screen.getByRole("dialog", { name: en.Session.outlineTitle })).toBeTruthy();
    viewport.set("wide");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("region", { name: en.Session.outlineTitle })).toBeNull();
    expect(outlineButton().getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the outline as a sheet from the bar's Outline button on a phone, giving focus back to it on close", async () => {
    const { emit } = await playing();
    emit(inTopic());
    const button = await screen.findByRole("button", { name: en.Session.outline });
    expect(screen.queryByRole("navigation", { name: en.Session.outlineList })).toBeNull();
    await userEvent.click(button);
    expect(screen.getByRole("dialog", { name: en.Session.outlineTitle })).toBeTruthy();
    expect(screen.queryByRole("region", { name: en.Session.outlineTitle })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(button);
  });

  it("has no outline button in the bar on a wide screen, and opens the outline from the rail's own button, folding back to it", async () => {
    stubLayout("wide");
    const { emit } = await playing();
    emit(inTopic());
    const bar = await screen.findByRole("group", { name: en.Session.controls });
    expect(within(bar).queryByRole("button", { name: en.Session.outline })).toBeNull();
    const rail = within(screen.getByRole("navigation", { name: en.Session.outlineList })).getByRole("button", { name: en.Session.outline });
    await userEvent.click(rail);
    expect(screen.getByRole("region", { name: en.Session.outlineTitle })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: en.Session.closeOutline }));
    expect(screen.queryByRole("region", { name: en.Session.outlineTitle })).toBeNull();
  });

  it("folds the floating outline on Escape and gives focus back to the rail's button", async () => {
    stubLayout("wide");
    const { emit } = await playing();
    emit(inTopic());
    const rail = await screen.findByRole("button", { name: en.Session.outline });
    rail.focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("region", { name: en.Session.outlineTitle })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: en.Session.outlineTitle })).toBeNull();
    expect(document.activeElement).toBe(rail);
  });

  it("shows a pointer over a tappable part of the Stage for a mouse only, and clears it on leave", async () => {
    const tapAt = vi.fn((): unknown => ({ id: "cp/b" }));
    const fake = fakeSession();
    vi.mocked(startPlayback).mockImplementation(((_loaded: unknown, options: { onStage?: (stage: unknown) => void }) => {
      options.onStage?.({ tapAt });
      return fake.session;
    }) as never);
    const view = mount("en");
    await userEvent.click(screen.getByRole("button", { name: en.Session.open }));
    await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
    fake.emit(inTopic());
    const svg = stageOf(view.container);

    await userEvent.pointer({ target: svg, coords: { clientX: 40, clientY: 30 } });
    await waitFor(() => expect(svg.style.cursor).toBe("pointer"));
    expect(tapAt).toHaveBeenCalledWith(40, 30);
    /* no re-render and no tutor call for hovering */
    expect(fake.session.handleTap).not.toHaveBeenCalled();
    expect(tutor.dispatch).not.toHaveBeenCalled();

    tapAt.mockReturnValue(null);
    await userEvent.pointer({ target: svg, coords: { clientX: 41, clientY: 31 } });
    await waitFor(() => expect(svg.style.cursor).toBe(""));

    tapAt.mockReturnValue({ id: "cp/b" });
    await userEvent.pointer({ target: svg, coords: { clientX: 42, clientY: 32 } });
    await waitFor(() => expect(svg.style.cursor).toBe("pointer"));
    fireEvent.pointerLeave(svg);
    expect(svg.style.cursor).toBe("");
  });

  it("shows no pointer where live answers are blocked, unless a Checkpoint is waiting for a tap", async () => {
    const tapAt = vi.fn((): unknown => ({ id: "cp/b" }));
    const fake = fakeSession();
    vi.mocked(startPlayback).mockImplementation(((_loaded: unknown, options: { onStage?: (stage: unknown) => void }) => {
      options.onStage?.({ tapAt });
      return fake.session;
    }) as never);
    const view = mount("en");
    await userEvent.click(screen.getByRole("button", { name: en.Session.open }));
    await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
    fake.emit(inTopic({ liveAnswersLeft: 0 }));
    const svg = stageOf(view.container);
    await userEvent.pointer({ target: svg, coords: { clientX: 10, clientY: 10 } });
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(svg.style.cursor).toBe("");

    const awaiting = {
      phase: "checkpoint", topic: "a", playing: false, loading: false, clip: null, positionMs: 0, durationMs: 0, sentence: null, applied: 0,
      checkpoint: { type: "choice", attempt: 1, awaiting: true, disabled: [], field: null, typed: [], question: "?", choices: [{ key: "a", text: "A" }] },
      greeting: null, generic: null, clipError: null, pace: "standard", error: null, slide: null,
    } as never;
    fake.emit(inTopic({ liveAnswersLeft: 0, playback: awaiting }));
    await userEvent.pointer({ target: svg, coords: { clientX: 11, clientY: 11 } });
    await waitFor(() => expect(svg.style.cursor).toBe("pointer"));
  });

  it("asks before ending from the top bar's End, and gives focus back to it on No", async () => {
    const { emit } = await playing();
    emit(inTopic());
    await screen.findByRole("button", { name: en.Session.ask.open });
    const end = screen.getByRole("button", { name: en.Session.end });
    expect(screen.getByRole("banner").contains(end)).toBe(true);
    expect(within(screen.getByRole("group", { name: en.Session.controls })).queryByRole("button", { name: en.Session.end })).toBeNull();
    expect(screen.queryByRole("button", { name: en.Session.exit })).toBeNull();
    await userEvent.click(end);
    await screen.findByRole("alertdialog");
    expect(router.push).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: en.Session.endSession.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(document.activeElement).toBe(end);
    expect(timeClient.end).not.toHaveBeenCalled();
  });

  it("leaves the course from the top bar's End after confirming", async () => {
    const { emit } = await playing();
    emit(inTopic());
    await userEvent.click(await screen.findByRole("button", { name: en.Session.end }));
    await userEvent.click(await screen.findByRole("button", { name: en.Session.endSession.confirm }));
    expect(router.push).toHaveBeenCalledWith("/c/calc");
  });

  it("leaves without asking once the Session is over: nothing is left to confirm", async () => {
    const { emit } = await playing();
    emit(inTopic({ ended: "closed" }));
    await userEvent.click(await screen.findByRole("button", { name: en.Session.exit }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(router.push).toHaveBeenCalledWith("/c/calc");
  });

  it.each(["ar", "en"] as const)("lays the rail, the Stage and the slides in the page's direction in %s, with no fixed direction on the layout", async (locale) => {
    stubLayout("wide");
    const { emit, view } = await playing(locale);
    emit(inTopic());
    const t = (locale === "ar" ? ar : en).Session;
    await screen.findByRole("navigation", { name: t.outlineList });
    const main = view.container.querySelector("main")!;
    expect(main.hasAttribute("dir")).toBe(false);
    for (const element of main.querySelectorAll("div, aside, nav, section")) expect(element.hasAttribute("dir")).toBe(false);
    /* The column is first in the tree so it falls on the start edge, then the stage, then the slides */
    const order = [screen.getByRole("navigation", { name: t.outlineList }), view.container.querySelector("svg[data-tour='stage']")!, screen.getByText(t.Slides.none)];
    expect(order[0]!.compareDocumentPosition(order[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1]!.compareDocumentPosition(order[2]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe.each(Object.keys(LAYOUT_MEDIA) as LayoutClass[])("the %s layout of a playing Session", (arrangement) => {
  beforeEach(() => {
    stubLayout(arrangement);
  });

  async function playing() {
    const fake = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(fake.session);
    const view = mount("en");
    await userEvent.click(screen.getByRole("button", { name: en.Session.open }));
    await waitFor(() => expect(fake.session.greet).toHaveBeenCalled());
    return { ...fake, view };
  }
  const lesson = lessonFile("one", ["a", "b"]) as never;
  const speaking = () =>
    snapshot({ phase: "topic", lesson: "one", topic: "a", manifest: lesson, playback: playbackSnapshot({ playing: true, positionMs: 2_000 }) });
  const silent = () => snapshot({ phase: "topic", lesson: "one", topic: "a", manifest: lesson });
  const anchor = (view: { container: HTMLElement }, name: string) => view.container.querySelector(`main [data-tour="${name}"]`);

  it("has the anchors the first-time tour points at: the Ask button, the Stage, the Pause button and the bar", async () => {
    const { emit, view } = await playing();
    emit(speaking());
    await screen.findByRole("button", { name: en.Session.pause });
    expect(anchor(view, "ask")?.querySelector("button[data-tool='ask']")).not.toBeNull();
    expect(anchor(view, "stage")).not.toBeNull();
    expect(anchor(view, "pause")).toBe(screen.getByRole("button", { name: en.Session.pause }));
    expect(anchor(view, "controls")).toBe(screen.getByRole("group", { name: en.Session.controls }));
  });

  it("points the tour's Pause step at the bar when nothing can be paused", async () => {
    const { emit, view } = await playing();
    emit(silent());
    await screen.findByRole("button", { name: en.Session.ask.open });
    expect(anchor(view, "pause")).toBeNull();
    expect(anchor(view, "controls")).not.toBeNull();
  });

  it("opens the chat from Ask with focus in the text box, and Escape closes it and gives focus back to Ask", async () => {
    const { session, emit } = await playing();
    emit(speaking());
    await userEvent.click(await screen.findByRole("button", { name: en.Session.ask.open }));
    const panel = screen.getByRole("region", { name: en.Session.chat });
    expect(document.activeElement).toBe(within(panel).getByRole("textbox", { name: en.Session.ask.label }));
    expect(session.ask).toHaveBeenCalledOnce();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: en.Session.chat })).toBeNull();
    const ask = screen.getByRole("button", { name: en.Session.ask.open });
    expect(document.activeElement).toBe(ask);
    expect(ask.getAttribute("aria-pressed")).toBe("false");
  });

  it("closes the chat from its own close button and gives focus back to Ask too", async () => {
    const { emit } = await playing();
    emit(speaking());
    await userEvent.click(await screen.findByRole("button", { name: en.Session.ask.open }));
    await userEvent.click(screen.getByRole("button", { name: en.Session.closeChat }));
    expect(screen.queryByRole("region", { name: en.Session.chat })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.Session.ask.open }));
  });

  it("says the one h1 the Topic's title whatever the arrangement", async () => {
    const { emit } = await playing();
    emit(speaking());
    await screen.findByRole("button", { name: en.Session.ask.open });
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Topic a"]);
  });
});
