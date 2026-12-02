// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { Session, SessionEvent, SessionSnapshot } from "@becan/player";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { ContentNotFoundError } from "@/lib/session/content";
import { openSession } from "@/lib/session/open-session";
import { SessionView } from "./session-view";
import { createPlayback, loadChapterFiles, releasePlayback, startPlayback } from "./play-session";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => router, Link: (props: ComponentProps<"a">) => <a {...props} /> }));
vi.mock("./play-session", () => ({ loadChapterFiles: vi.fn(), startPlayback: vi.fn(), createPlayback: vi.fn(), releasePlayback: vi.fn() }));
vi.mock("@/lib/session/open-session", () => ({ openSession: vi.fn() }));
const timeClient = vi.hoisted(() => ({
  heartbeat: vi.fn(async (): Promise<unknown> => ({ kind: "reply", reply: { state: "open", secondsLeft: 1000 } })),
  end: vi.fn(async () => true),
}));
vi.mock("@/lib/session/session-time-client", () => ({ createSessionTimeClient: () => timeClient }));

const opened = {
  sessionId: "s1", grantedSeconds: 1500, secondsLeft: 1500, sessionLimit: "session" as const,
  liveAnswers: { cap: 10, used: 0 }, resume: null, pace: "standard" as const,
};
const snapshot = (over: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  phase: "greeting", lesson: "l1", manifest: null, topic: null, pace: "standard", topicPace: null, resume: null, next: null, back: null,
  loading: false, playback: null, error: null,
  discussion: null, chip: null, liveAnswersLeft: null, secondsLeft: null, ended: null, ...over,
});

/** نواة مزيّفة: تحفظ مستمع اللقطة، ويُرسل الاختبار لقطاتها. */
function fakeSession() {
  let listener: (s: SessionSnapshot) => void = () => {};
  let current = snapshot();
  const session = {
    subscribe: vi.fn((l: (s: SessionSnapshot) => void) => { listener = l; return () => {}; }),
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
    snapshot: vi.fn(() => current),
    dispose: vi.fn(),
    takeCountedSeconds: vi.fn(() => 0),
    reportHeartbeat: vi.fn(),
  };
  return { session: session as unknown as Session & typeof session, emit: (s: SessionSnapshot) => act(() => { current = s; listener(s); }) };
}

const tree = (locale: "ar" | "en", minutesRemaining: number | null, origins = { json: "/cdn", media: "https://cdn.example.com" }) => (
  <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
    <SessionView courseName="Calculus" courseSlug="calc" chapterNo={3} chapterTitle="الأول" minutes={30}
      origins={origins} minutesRemaining={minutesRemaining} />
  </NextIntlClientProvider>
);
function mount(locale: "ar" | "en" = "ar", minutesRemaining: number | null = null) {
  return render(tree(locale, minutesRemaining));
}

const playback = { audio: {}, clock: {} } as never;

const lessonFile = (slug: string, topics: string[]) => ({
  format: 0, lesson: slug, release: `R-${slug}`, title: { ar: `درس ${slug}`, en: `Lesson ${slug}` }, voice_key: "v", stage: "0.3.0", images: [],
  topics: topics.map((t) => ({ slug: t, title: { ar: `موضوع ${t}`, en: `Topic ${t}` }, checkpoint: false, duration_ms: {} })),
});
/** فصل من درسين؛ مواضيع الدرس الثاني من `lesson.json` عبر محمِّل إصداره كما تقرؤه النواة */
const loaded = {
  chapter: { format: 0, course_id: "calc", chapter_id: "ch_3", lessons: [
    { slug: "one", release: "R-one", title: { ar: "درس one", en: "Lesson one" } },
    { slug: "two", release: "R-two", title: { ar: "درس two", en: "Lesson two" } },
  ] },
  loader: { id: "chapter-loader" },
  player: {
    releaseLoader: vi.fn((_parent: unknown, lesson: string, release: string) => ({ lesson, release })),
    loadLesson: vi.fn(async (loader: { lesson: string }) => lessonFile(loader.lesson, ["x", "y"])),
  },
} as never;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  vi.mocked(loadChapterFiles).mockResolvedValue(loaded);
  vi.mocked(createPlayback).mockReturnValue(playback);
  vi.mocked(openSession).mockResolvedValue({ kind: "opened", session: opened });
});
afterEach(async () => {
  cleanup();
  /* ترك الشاشة يرسل نبضته الأخيرة و`end` بعد دورة: تُنتظر قبل تصفير المحاكيات كي لا تتسرّب إلى الاختبار التالي */
  await new Promise((resolve) => setTimeout(resolve, 5));
  timeClient.heartbeat.mockReset().mockResolvedValue({ kind: "reply", reply: { state: "open", secondsLeft: 1000 } });
  timeClient.end.mockReset().mockResolvedValue(true);
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const open = () => userEvent.click(screen.getByRole("button", { name: ar.Session.open }));

describe("before the Session opens", () => {
  it("shows the Chapter, its length, the explanation language and the remaining minutes, and opens nothing yet", () => {
    mount("ar", 13);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("الأول");
    expect(screen.getByRole("group", { name: ar.Session.explanationLanguage })).toBeTruthy();
    expect(screen.getByText(/باقي لك 13 دقيقةً/)).toBeTruthy();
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
    expect(vi.mocked(startPlayback).mock.calls[0]).toEqual([loaded, expect.objectContaining({ language: "English", opened: { pace: opened.pace, resume: opened.resume } })]);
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

    /* حدث نقطة الاستئناف والإيقاع يصلان الخادم */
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
      greeting: null, pace: "standard", error: null,
    },
  });
  const stageOf = (container: HTMLElement) => container.querySelector('svg[class*="aspect-"]') as SVGSVGElement;

  it("sends taps on the Stage to the core only while a choice Checkpoint waits, and hides the Stage from assistive technology", async () => {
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
    expect(session.handleTap).not.toHaveBeenCalled();

    emit(choiceSnapshot());
    await userEvent.click(stage);
    expect(session.handleTap).toHaveBeenCalledOnce();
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

  it("reads the Resume point and Pace back from POST /sessions: the Greeting offers Continue and the Pace selector shows the stored Pace", async () => {
    vi.mocked(openSession).mockResolvedValue({
      kind: "opened",
      session: { ...opened, resume: { lesson: "one", topic: "y", finished: false }, pace: "revision" },
    });
    const { session, emit } = fakeSession();
    /* النواة المزيّفة تعيد من لقطتها ما أُعطيته عند الإنشاء، كما تفعل الحقيقية */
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
    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    expect(screen.getByRole("radio", { name: "Revision" }).getAttribute("aria-checked")).toBe("true");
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
    await userEvent.click(await screen.findByRole("button", { name: "Topic a" }));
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
    /* مواضيع الدرس الثاني جُلبت بمحمِّل إصداره، ومواضيع الجاري من اللقطة بلا جلب */
    await userEvent.click(await screen.findByRole("button", { name: "Topic y" }));
    const player = (loaded as unknown as { player: { releaseLoader: ReturnType<typeof vi.fn>; loadLesson: ReturnType<typeof vi.fn> } }).player;
    expect(player.releaseLoader).toHaveBeenCalledExactlyOnceWith({ id: "chapter-loader" }, "two", "R-two");
    expect(session.jump).toHaveBeenCalledExactlyOnceWith({ lesson: "two", topic: "y" });

    await userEvent.click(screen.getByRole("button", { name: en.Session.backToPlace }));
    expect(session.back).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: en.Session.restartTopic }));
    expect(session.restartTopic).toHaveBeenCalledOnce();

    await userEvent.click(screen.getByRole("button", { name: en.Session.outline }));
    await userEvent.click(await screen.findByRole("radio", { name: "Detailed" }));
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
    expect(vi.mocked(startPlayback).mock.calls[1][1].opened).toEqual({ pace: "detailed", resume: { lesson: "l1", topic: "t4", finished: false } });
  });

  it("does not restart a running Session when the page re-renders with equal origins (router.refresh)", async () => {
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    const { rerender } = mount();
    await open();
    await waitFor(() => expect(session.greet).toHaveBeenCalledOnce());
    rerender(tree("ar", 12, { json: "/cdn", media: "https://cdn.example.com" }));
    rerender(tree("ar", null, { json: "/cdn", media: "https://cdn.example.com" }));
    expect(startPlayback).toHaveBeenCalledOnce();
    expect(session.dispose).not.toHaveBeenCalled();
    expect(session.greet).toHaveBeenCalledOnce();
  });

  it("leaves for the Course page from the exit button", async () => {
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    mount();
    await open();
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.exit }));
    expect(router.push).toHaveBeenCalledWith("/c/calc");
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
      expect(session.reportHeartbeat).toHaveBeenCalledExactlyOnceWith({ state: "open", secondsLeft: 1000 });
      unmount();
      await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
      /* لا نبضة دورية بعد الإغلاق: ما يلي نبضة الخروج الأخيرة (keepalive) وحدها */
      const periodic = (timeClient.heartbeat.mock.calls as unknown as [string, number, { keepalive: boolean }][]).filter((call) => !call[2].keepalive);
      expect(periodic).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves the end's Resume point and ends the Session with the core's reason, and shows the ended state with the way back", async () => {
    const { emit } = await mountPlaying(3);
    const resume = { lesson: "l1", topic: "t2", finished: false };
    /* مثل النواة الحقيقية: `ended` يُوضع قبل أن يصدر حدث `end` */
    emit(snapshot({ phase: "time-up", ended: "time_up", secondsLeft: 0 }));
    act(() => onEvent()({ type: "end", reason: "time_up", resume }));

    await waitFor(() => expect(timeClient.end).toHaveBeenCalledExactlyOnceWith("s1", "time_up"));
    expect(timeClient.heartbeat).toHaveBeenLastCalledWith("s1", 3, { keepalive: true });
    expect(vi.mocked(fetch).mock.calls.map(([url, init]) => [url, init?.method, init?.body])).toContainEqual([
      "/api/v1/me/progress/calc/3", "PUT", JSON.stringify(resume),
    ]);
    expect(screen.getByText(ar.Session.ended.time_up.title)).toBeTruthy();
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
    timeClient.heartbeat.mockResolvedValueOnce({ kind: "reply", reply: { state: reason, secondsLeft: 0 } });
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(await screen.findByText(ar.Session.ended[reason].title)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: ar.Session.backCourse }));
    expect(router.push).toHaveBeenCalledWith("/c/calc");
    expect(timeClient.end).not.toHaveBeenCalled();
  });

  it("saves the current Resume point when the student leaves while time-up is playing, since the core's end is lost with it", async () => {
    const { session, emit } = await mountPlaying();
    act(() => onEvent()({ type: "resume-point", resume: { lesson: "l1", topic: "t3", finished: false } }));
    session.snapshot.mockReturnValue(snapshot({ secondsLeft: 0 }));
    emit(snapshot({ phase: "time-up", secondsLeft: 0 }));
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.exit }));
    await waitFor(() => expect(timeClient.end).toHaveBeenCalledExactlyOnceWith("s1", "student"));
    const puts = vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/v1/me/progress/calc/3");
    expect(puts).toHaveLength(2);
  });

  it("sends the student to sign-in when a heartbeat says the sign-in expired", async () => {
    await mountPlaying();
    timeClient.heartbeat.mockResolvedValueOnce({ kind: "signed-out" });
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/sign-in?${new URLSearchParams({ next: "/session/calc/3" })}`));
  });

  it("sends the last heartbeat and end student when the student leaves by the exit button", async () => {
    await mountPlaying(8);
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.exit }));
    expect(router.push).toHaveBeenCalledWith("/c/calc");
    await waitFor(() => expect(timeClient.end).toHaveBeenCalledExactlyOnceWith("s1", "student"));
    expect(timeClient.heartbeat).toHaveBeenLastCalledWith("s1", 8, { keepalive: true });
  });

  it("ends as student when the screen is left without a button (back in the browser)", async () => {
    const { unmount } = await mountPlaying();
    unmount();
    await waitFor(() => expect(timeClient.end).toHaveBeenCalledExactlyOnceWith("s1", "student"));
  });

  it("shows the time left only in the last five minutes", async () => {
    const { emit } = await mountPlaying();
    emit(snapshot({ secondsLeft: 900 }));
    expect(screen.queryByText(/باقي في هذي الحصة/)).toBeNull();
    emit(snapshot({ secondsLeft: 61 }));
    expect(screen.getByText(/باقي في هذي الحصة دقيقتين/)).toBeTruthy();
  });

  it("sends one more heartbeat when the page is hidden, and no end", async () => {
    await mountPlaying(5);
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    await waitFor(() => expect(timeClient.heartbeat).toHaveBeenCalledExactlyOnceWith("s1", 5, { keepalive: true }));
    expect(timeClient.end).not.toHaveBeenCalled();
  });
});

describe("outcomes that are not a Session", () => {
  const allowance = (usage: { sessions: number; seconds: number }) => ({
    unlimited: false,
    plan: { id: "free", name: { ar: "مجانية", en: "Free" } },
    period: { start: "2026-10-01T00:00:00Z", end: "2026-10-30T22:00:00Z" },
    limits: { sessions: 6, seconds: 3600, enrollments: 1, sessionSeconds: 1800, minStartSeconds: 180 },
    usage: { ...usage, enrollments: 1 },
  });

  it("shows the used-up state straight from a refusal, with the current usage, even when the page thought the start was fine", async () => {
    vi.mocked(openSession).mockResolvedValue({ kind: "used-up" });
    /* 3450 ثانية من 3600: الصفحة (قراءتها قديمة) رأت البدء متاحًا، والخادم يرفض لأن الباقي دون الحدّ الأدنى للبدء */
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(allowance({ sessions: 4, seconds: 3450 })), { status: 200 }));
    mount();
    await open();
    expect(await screen.findByText(/31 أكتوبر 2026/)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("الأول");
    expect(screen.getByRole("link", { name: ar.Quota.usedUp.compare })).toBeTruthy();
    expect(screen.getByRole("button", { name: ar.Session.backCourse })).toBeTruthy();
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/api/v1/me/allowance");
    expect(startPlayback).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("does not stay silent when the usage cannot be read after a used-up refusal", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(openSession).mockResolvedValue({ kind: "used-up" });
    vi.mocked(fetch).mockRejectedValue(new TypeError("network"));
    mount();
    await open();
    expect((await screen.findByRole("alert")).textContent).toBe(ar.Session.connectionFailed);
    error.mockRestore();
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
