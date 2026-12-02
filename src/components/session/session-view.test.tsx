// @vitest-environment jsdom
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
import { loadChapterFiles, startPlayback } from "./play-session";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => router }));
vi.mock("./play-session", () => ({ loadChapterFiles: vi.fn(), startPlayback: vi.fn(), unlockAudio: vi.fn() }));
vi.mock("@/lib/session/open-session", () => ({ openSession: vi.fn() }));

const opened = {
  sessionId: "s1", grantedSeconds: 1500, secondsLeft: 1500, sessionLimit: "session" as const,
  liveAnswers: { cap: 10, used: 0 }, resume: null, pace: "standard" as const,
};
const snapshot = (over: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  phase: "greeting", lesson: "l1", manifest: null, topic: null, pace: "standard", topicPace: null, resume: null, next: null, back: null,
  loading: false, playback: null, error: null, ...over,
});

/** نواة مزيّفة: تحفظ مستمع اللقطة، ويُرسل الاختبار لقطاتها. */
function fakeSession() {
  let listener: (s: SessionSnapshot) => void = () => {};
  const session = {
    subscribe: vi.fn((l: (s: SessionSnapshot) => void) => { listener = l; return () => {}; }),
    greet: vi.fn(async () => {}),
    start: vi.fn(async () => true),
    continue: vi.fn(async () => true),
    startOver: vi.fn(async () => true),
    skip: vi.fn(() => true),
    answerNumber: vi.fn(() => true),
    pause: vi.fn(), resume: vi.fn(async () => {}),
    handleTap: vi.fn(() => null),
    snapshot: vi.fn(() => snapshot()),
    dispose: vi.fn(),
  };
  return { session: session as unknown as Session & typeof session, emit: (s: SessionSnapshot) => act(() => listener(s)) };
}

function mount(locale: "ar" | "en" = "ar", minutesRemaining: number | null = null) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <SessionView courseName="Calculus" courseSlug="calc" chapterNo={3} chapterTitle="الأول" minutes={30}
        origins={{ json: "/cdn", media: "https://cdn.example.com" }} minutesRemaining={minutesRemaining} />
    </NextIntlClientProvider>,
  );
}

const loaded = { fake: "chapter" } as never;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  vi.mocked(loadChapterFiles).mockResolvedValue(loaded);
  vi.mocked(openSession).mockResolvedValue({ kind: "opened", session: opened });
});
afterEach(() => {
  cleanup();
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
    expect(vi.mocked(startPlayback).mock.calls[0]).toEqual([loaded, expect.objectContaining({ language: "English", opened })]);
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

  it("taps on the Stage go to the core, and the Session is disposed when the student leaves", async () => {
    const { session } = fakeSession();
    vi.mocked(startPlayback).mockReturnValue(session);
    const { unmount } = mount();
    await open();
    const stage = await screen.findByRole("img", { name: ar.Session.stageLabel });
    await userEvent.click(stage);
    expect(session.handleTap).toHaveBeenCalledOnce();
    unmount();
    expect(session.dispose).toHaveBeenCalledOnce();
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

describe("outcomes that are not a Session", () => {
  it("re-reads the page when the Allowance is used up, so today's used-up state shows", async () => {
    vi.mocked(openSession).mockResolvedValue({ kind: "used-up" });
    mount();
    await open();
    await waitFor(() => expect(router.refresh).toHaveBeenCalledOnce());
    expect(startPlayback).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: ar.Session.open })).toBeTruthy();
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
