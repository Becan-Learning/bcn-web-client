// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import * as player from "@becan/player";
import * as stageModule from "@becan/stage";
import { createMemoryLoader, type FakeClock } from "@becan/player/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import type { ChatTurn } from "@/lib/session/ask-flow";
import { AskTranscript } from "./ask-chat";
import { chapterFiles, createTestStage, flush, liveClock } from "@/lib/session/live-rig.test-helper";
import { markTourSeen } from "@/lib/session/tour";
import { SessionView } from "./session-view";
import { createPlayback, loadChapterFiles, startPlayback } from "@/lib/session/play-session";

/* Commands from the front door on the real screen (W7): the bcn-stage core and its stage are real, and the only fakes are the room, the network and the clock.
   What is verified from the screen: the chat line for what happened, the «أنهِ الحصة؟» (End the session?) dialog (yes and no), the transient buttons («ارجع لمكانك» (Go back to your place), «أعد هذا
   الموضوع» (Replay this topic)) and the button while a general clip plays. */

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => router, Link: (props: ComponentProps<"a">) => <a {...props} /> }));
vi.mock("@/lib/session/play-session", () => ({ loadChapterFiles: vi.fn(), warmChapterFiles: vi.fn(), startPlayback: vi.fn(), createPlayback: vi.fn(), releasePlayback: vi.fn() }));
vi.mock("@/lib/session/open-session", () => ({
  openSession: vi.fn(async () => ({
    kind: "opened",
    session: { sessionId: "s1", grantedSeconds: 1500, secondsLeft: 1500, sessionLimit: "session", liveAnswers: { cap: 10, used: 0 }, resume: null, pace: "standard", paces: ["detailed", "standard", "revision"] },
  })),
}));
vi.mock("@/lib/session/tutor-dispatch", () => ({ callTutor: vi.fn(async () => ({ kind: "ok", token: "jwt", serverUrl: "wss://lk.example.com" })) }));
const rooms = vi.hoisted(() => ({ connect: vi.fn(), audio: vi.fn(() => ({ pause() {}, removeAttribute() {}, remove() {} })) }));
vi.mock("@/lib/session/tutor-room", () => ({ connectLivekitRoom: rooms.connect, createAgentAudio: rooms.audio, acquireLivekitMic: vi.fn() }));
const timeClient = vi.hoisted(() => ({
  heartbeat: vi.fn(async (): Promise<unknown> => ({ kind: "reply", reply: { state: "open", secondsLeft: 1000 } })),
  end: vi.fn(async () => true),
}));
vi.mock("@/lib/session/session-time-client", () => ({ createSessionTimeClient: () => timeClient }));


type Events = { onTutor(raw: unknown): void; onStage(raw: unknown): void };

describe("the front door's controls on the Session screen", () => {
  let clock: FakeClock;
  let events: Events;
  let sent: { topic: string; message: Record<string, unknown> }[];
  let session: player.Session;
  let disconnected: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    markTourSeen("acc1");
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    vi.stubGlobal("Audio", class { src = ""; onended: (() => void) | null = null; play = vi.fn(async () => {}); pause = vi.fn(); });
    sent = [];
    disconnected = vi.fn();
    clock = liveClock();
    const loader = createMemoryLoader(chapterFiles(["lesson-one", "lesson-two"]));
    vi.mocked(createPlayback).mockReturnValue({ audio: {}, clock } as never);
    vi.mocked(loadChapterFiles).mockImplementation(async () => ({ stage: stageModule, player, loader, chapter: await player.loadChapter(loader) }) as never);
    vi.mocked(startPlayback).mockImplementation((loaded, options) => {
      const made = createTestStage(options.svg);
      session = player.createSession({
        stage: made.stage, clock: options.clock, loader: loaded.loader, chapter: loaded.chapter, lang: "ar",
        pace: options.opened.pace, paces: options.opened.paces, resume: options.opened.resume, liveAnswers: options.opened.liveAnswers,
      });
      session.onEvent(options.onEvent);
      return session;
    });
    rooms.connect.mockImplementation(async (_join: unknown, roomEvents: Events) => {
      events = roomEvents;
      return {
        agentPresent: true,
        publish: async (topic: string, json: string) => { sent.push({ topic, message: JSON.parse(json) }); },
        unlockAudio: () => {}, setSilenced: () => {}, disconnect: disconnected,
      };
    });
  });
  afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 5));
    timeClient.heartbeat.mockReset().mockResolvedValue({ kind: "reply", reply: { state: "open", secondsLeft: 1000 } });
    timeClient.end.mockReset().mockResolvedValue(true);
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  const finish = async () => {
    await act(async () => {
      clock.advance(clock.durationMs - clock.positionMs);
      await flush();
      await flush();
    });
  };

  /** The student in `alpha` types a question; returns its number in the core */
  async function askSomething(text = "غيّر الوتيرة") {
    render(
      <NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC">
        <SessionView accountId="acc1" courseName="Calculus" courseSlug="calc" chapterNo={3} chapterTitle="الأول" minutes={30} languages={["Arabic", "English"]}
          origins={{ json: "/cdn", media: "https://cdn.example.com" }} minutesRemaining={null} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: ar.Session.open }));
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.begin }));
    await finish();   // intro
    act(() => clock.advance(1200));
    await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.open }));
    const box = screen.getByRole("textbox", { name: ar.Session.ask.label });
    await userEvent.click(box);
    await userEvent.type(box, text);
    await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.send }));
    await waitFor(() => expect(sent.some((m) => m.topic === "ask")).toBe(true));
    return (sent.find((m) => m.topic === "ask")!.message as { turn: number }).turn;
  }
  const deliver = async (turn: number, control: Record<string, unknown>) => {
    await act(async () => {
      events.onTutor({ type: "control", turn, via: "front_door", ...control });
      await flush();
    });
  };
  const dialog = () => screen.queryByRole("alertdialog");

  it("asks 'End this session?' on screen for end_session; No changes nothing and the Session goes on as it was", async () => {
    const turn = await askSomething("خلّصنا");
    const before = { phase: session.snapshot().phase, topic: session.snapshot().topic, discussion: session.snapshot().discussion };
    await deliver(turn, { action: "end_session" });

    const confirm = await screen.findByRole("alertdialog", { name: ar.Session.endSession.title });
    expect(confirm.getAttribute("aria-describedby")).toBeTruthy();
    expect(within(screen.getByRole("log", { name: ar.Session.ask.transcript })).getByText(ar.Session.ask.control.end_session)).toBeTruthy();
    /* First focus is on «كمّل الحصة» (Continue the session): an accidental press does not end the session */
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: ar.Session.endSession.cancel })));
    expect(timeClient.end).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: ar.Session.endSession.cancel }));
    await waitFor(() => expect(dialog()).toBeNull());
    expect(timeClient.end).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(disconnected).not.toHaveBeenCalled();
    expect(session.snapshot().ended).toBeNull();
    expect({ phase: session.snapshot().phase, topic: session.snapshot().topic }).toEqual({ phase: before.phase, topic: before.topic });
    expect(session.snapshot().discussion).not.toBeNull();
    expect(screen.getByRole("textbox", { name: ar.Session.ask.label })).toBeTruthy();
  });

  it("closes the dialog on Escape the same way", async () => {
    const turn = await askSomething("خلّصنا");
    await deliver(turn, { action: "end_session" });
    await screen.findByRole("alertdialog");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(dialog()).toBeNull());
    expect(timeClient.end).not.toHaveBeenCalled();
    expect(session.snapshot().ended).toBeNull();
  });

  it("returns focus to the element that was focused when the dialog opened, and to Pause when that is gone", async () => {
    const turn = await askSomething("خلّصنا");
    const box = screen.getByRole("textbox", { name: ar.Session.ask.label });
    box.focus();
    await deliver(turn, { action: "end_session" });
    await screen.findByRole("alertdialog");
    await userEvent.click(screen.getByRole("button", { name: ar.Session.endSession.cancel }));
    await waitFor(() => expect(dialog()).toBeNull());
    expect(document.activeElement).toBe(box);
  });

  it("returns focus to Pause when the element that was focused is gone by the time the dialog closes", async () => {
    render(
      <NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC">
        <SessionView accountId="acc1" courseName="Calculus" courseSlug="calc" chapterNo={3} chapterTitle="الأول" minutes={30} languages={["Arabic", "English"]}
          origins={{ json: "/cdn", media: "https://cdn.example.com" }} minutesRemaining={null} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: ar.Session.open }));
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.begin }));
    await finish();   // intro
    act(() => clock.advance(1200));
    const pause = await screen.findByRole("button", { name: ar.Session.pause });
    const gone = document.createElement("button");
    document.body.appendChild(gone);
    gone.focus();
    await act(async () => { void session.tutor({ type: "control", turn: 1, via: "front_door", action: "end_session" }); await flush(); });
    await screen.findByRole("alertdialog");
    gone.remove();
    await userEvent.click(screen.getByRole("button", { name: ar.Session.endSession.cancel }));
    await waitFor(() => expect(dialog()).toBeNull());
    expect(document.activeElement).toBe(pause);
  });

  it("ends the Session as the student leaving on Yes: last heartbeat, end student, back to the Course, and the room closes as the screen goes", async () => {
    const turn = await askSomething("خلّصنا");
    await deliver(turn, { action: "end_session" });
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.endSession.confirm }));

    await waitFor(() => expect(timeClient.end).toHaveBeenCalledExactlyOnceWith("s1", "student"));
    expect(timeClient.heartbeat).toHaveBeenLastCalledWith("s1", expect.any(Number), { keepalive: true });
    expect(router.push).toHaveBeenCalledWith("/c/calc");
    expect(dialog()).toBeNull();
    /* The link is closed by tearing down the screen as it leaves for the course (no second close here) */
    expect(disconnected).not.toHaveBeenCalled();
    cleanup();
    expect(disconnected).toHaveBeenCalled();
  });

  it("shows no dialog for any other control, and a second end_session while it is open leaves one dialog", async () => {
    const turn = await askSomething();
    await deliver(turn, { action: "set_pace", pace: "revision" });
    expect(dialog()).toBeNull();
    await deliver(turn, { action: "end_session" });
    await deliver(turn, { action: "end_session" });
    await screen.findByRole("alertdialog");
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
  });

  it("closes the dialog when the Session ends under it", async () => {
    const turn = await askSomething("خلّصنا");
    await deliver(turn, { action: "end_session" });
    await screen.findByRole("alertdialog");
    act(() => { session.reportHeartbeat({ state: "closed", secondsLeft: 0 } as never); });
    await waitFor(() => expect(dialog()).toBeNull());
  });

  describe("the chat line for a control", () => {
    const log = () => screen.getByRole("log", { name: ar.Session.ask.transcript });

    it("replaces the wait for an answer with a short line, and a Pace set by a control moves the Pace selector and offers Restart", async () => {
      const turn = await askSomething();
      expect(within(log()).getByText(ar.Session.ask.waiting)).toBeTruthy();
      await deliver(turn, { action: "set_pace", pace: "revision" });
      expect(within(log()).queryByText(ar.Session.ask.waiting)).toBeNull();
      expect(within(log()).getByText(ar.Session.ask.control.set_pace.revision)).toBeTruthy();
      expect(timeClient.end).not.toHaveBeenCalled();
      /* The rhythm is written by the core event, and the topic in progress at its pace: the replay button */
      await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([url]) => url === "/api/v1/me/pace")).toBe(true));
      expect(JSON.parse(vi.mocked(fetch).mock.calls.find(([url]) => url === "/api/v1/me/pace")![1]!.body as string)).toEqual({ pace: "revision" });
      expect(await screen.findByRole("button", { name: ar.Session.restartTopic })).toBeTruthy();
      /* The pace button in the bar names the new pace, and its menu shows it as selected */
      const paceName = ar.Session.paceNow.replace("{pace}", ar.Session.paceOptions.revision);
      await userEvent.click(screen.getByRole("button", { name: paceName }));
      expect(await screen.findByRole("menuitemradio", { name: ar.Session.paceOptions.revision, checked: true })).toBeTruthy();
    });

    it.each([
      [{ action: "pause" }, ar.Session.ask.control.pause],
      [{ action: "unsupported", what: "speed" }, ar.Session.ask.control.unsupported.speed],
      [{ action: "unsupported", what: "language" }, ar.Session.ask.control.unsupported.language],
      [{ action: "unsupported", what: "weather" }, ar.Session.ask.control.unsupported.other],
      [{ action: "set_pace", pace: "standard" }, ar.Session.ask.control.pace_same.standard],
    ])("says what happened for %j", async (control, line) => {
      const turn = await askSomething();
      await deliver(turn, control);
      expect(within(log()).getByText(line)).toBeTruthy();
    });

    it("says the Pace is already what was asked when the core left it as it was", async () => {
      const turn = await askSomething();
      await deliver(turn, { action: "set_pace", pace: "revision" });
      await userEvent.click(screen.getByRole("textbox", { name: ar.Session.ask.label }));
      await userEvent.type(screen.getByRole("textbox", { name: ar.Session.ask.label }), "أكثر إيجازًا");
      await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.send }));
      await waitFor(() => expect(sent.filter((m) => m.topic === "ask")).toHaveLength(2));
      const second = (sent.filter((m) => m.topic === "ask")[1]!.message as { turn: number }).turn;
      await deliver(second, { action: "set_pace", pace: "revision" });
      expect(within(log()).getByText(ar.Session.ask.control.pace_same.revision)).toBeTruthy();
    });

    it("ends the Discussion with a jump's move: the chat is emptied and the Stage goes to the lesson", async () => {
      const turn = await askSomething("روح للدرس الثاني");
      await deliver(turn, { action: "jump", target: { lesson: "lesson-two" } });
      await waitFor(() => expect(session.snapshot().lesson).toBe("lesson-two"));
      expect(session.snapshot().discussion).toBeNull();
    });
  });

  describe("the line for a jump", () => {
    const turns = (control: ChatTurn["control"]): ChatTurn[] => [{
      turn: 1, text: "روح", spoken: false, chip: null, state: "handled", answer: null, interrupted: false, refusal: null, failure: null, control, retryable: true,
    }];

    it.each([["ar", ar], ["en", en]] as const)("names the place in the explanation's own direction inside the %s interface sentence", (locale, messages) => {
      const { container } = render(
        <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
          <AskTranscript turns={turns({ action: "jump", place: "Topic Two" })} lang="en" onRetry={() => {}} />
        </NextIntlClientProvider>,
      );
      const name = container.querySelector("bdi")!;
      expect(name.textContent).toBe("Topic Two");
      expect(name.getAttribute("lang")).toBe("en");
      expect(name.getAttribute("dir")).toBe("ltr");
      expect(container.querySelector("li")!.textContent).toContain(locale === "ar" ? "ننتقل إلى" : "Going to");
    });

    it("shows the heard words of a spoken question, then the control's line", () => {
      const spoken: ChatTurn[] = [{ ...turns({ action: "set_pace", pace: "revision", unchanged: false })[0]!, text: "خلّ الشرح أسرع", spoken: true }];
      render(
        <NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC">
          <AskTranscript turns={spoken} lang="ar" onRetry={() => {}} />
        </NextIntlClientProvider>,
      );
      const items = screen.getAllByRole("listitem");
      expect(items).toHaveLength(1);
      const text = items[0]!.textContent!;
      expect(text.indexOf("خلّ الشرح أسرع")).toBeGreaterThanOrEqual(0);
      expect(text.indexOf(ar.Session.ask.control.set_pace.revision)).toBeGreaterThan(text.indexOf("خلّ الشرح أسرع"));
      expect(text).toContain(ar.Session.ask.voice.heard);
    });

    it("says it plainly when the place has no title yet", () => {
      render(
        <NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC">
          <AskTranscript turns={turns({ action: "jump", place: null })} lang="ar" onRetry={() => {}} />
        </NextIntlClientProvider>,
      );
      expect(screen.getByText(ar.Session.ask.control.jumpSomewhere)).toBeTruthy();
    });

    it("has the same lines in both message files", () => {
      expect(Object.keys(en.Session.ask.control)).toEqual(Object.keys(ar.Session.ask.control));
      expect(Object.keys(en.Session.endSession)).toEqual(Object.keys(ar.Session.endSession));
    });
  });

  describe("a generic clip the voice lacks (404)", () => {
    it("is not a Session failure: no connection-lost bar, no Retry, and the Discussion, the chat box and Continue stay usable", async () => {
      const turn = await askSomething();
      const load = clock.load.bind(clock);
      vi.spyOn(clock, "load").mockImplementation(async (url: string) => {
        if (url.includes("/pace-")) throw new Error(`404 ${url}`);
        return load(url);
      });
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      await deliver(turn, { action: "set_pace", pace: "revision" });
      await waitFor(() => expect(session.snapshot().playback?.clipError).toMatchObject({ clip: "pace-revision" }));

      expect(session.snapshot().error).toBeNull();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("pace-revision"), expect.stringContaining("404"));
      expect(screen.queryByText(ar.Session.connectionFailed)).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByRole("button", { name: ar.Session.retry })).toBeNull();
      /* The command was done and the line says it, and the discussion is still open as it was */
      expect(within(screen.getByRole("log", { name: ar.Session.ask.transcript })).getByText(ar.Session.ask.control.set_pace.revision)).toBeTruthy();
      expect(session.snapshot().pace).toBe("revision");
      expect(session.snapshot().discussion).not.toBeNull();
      expect(screen.getByRole("textbox", { name: ar.Session.ask.label })).toBeTruthy();
      expect(screen.getByRole("button", { name: ar.Session.restartTopic })).toBeTruthy();

      await userEvent.click(screen.getByRole("button", { name: ar.Session.continue }));
      await waitFor(() => expect(session.snapshot().discussion).toBeNull());
      expect(session.snapshot().playback?.playing).toBe(true);
      expect(screen.queryByText(ar.Session.connectionFailed)).toBeNull();
    });
  });

  describe("a generic clip over the explanation", () => {
    it("shows Pause (not Play) while a Pace confirmation plays over Base content, and Play again once the audio is held", async () => {
      render(
        <NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC">
          <SessionView accountId="acc1" courseName="Calculus" courseSlug="calc" chapterNo={3} chapterTitle="الأول" minutes={30} languages={["Arabic", "English"]}
            origins={{ json: "/cdn", media: "https://cdn.example.com" }} minutesRemaining={null} />
        </NextIntlClientProvider>,
      );
      await userEvent.click(screen.getByRole("button", { name: ar.Session.open }));
      await userEvent.click(await screen.findByRole("button", { name: ar.Session.begin }));
      await finish();   // intro
      act(() => clock.advance(1200));
      expect(screen.getByRole("button", { name: ar.Session.pause })).toBeTruthy();

      await act(async () => {
        void session.tutor({ type: "control", turn: 1, via: "front_door", action: "set_pace", pace: "revision" });
        await flush();
      });
      await waitFor(() => expect(session.snapshot().playback?.generic).toBe("pace-revision"));
      /* No ambiguity: a clip is being heard, so the button is «أوقف» (Stop) and nothing says «شغّل» (Play) */
      expect(screen.getByRole("button", { name: ar.Session.pause })).toBeTruthy();
      expect(screen.queryByRole("button", { name: ar.Session.play })).toBeNull();
      expect(screen.getByRole("button", { name: ar.Session.restartTopic })).toBeTruthy();

      await userEvent.click(screen.getByRole("button", { name: ar.Session.pause }));
      await waitFor(() => expect(session.snapshot().playback?.generic).toBeNull());
      expect(await screen.findByRole("button", { name: ar.Session.play })).toBeTruthy();
      expect(session.snapshot().playback?.playing).toBe(false);
    });
  });
});
