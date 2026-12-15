// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import * as player from "@becan/player";
import * as stageModule from "@becan/stage";
import type { Stage } from "@becan/stage";
import { createMemoryLoader, type FakeClock } from "@becan/player/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import stream from "@/lib/session/fixtures/live_stream_ar.json";
import { chapterFiles, createTestStage, flush, liveClock } from "@/lib/session/live-rig.test-helper";
import { markTourSeen } from "@/lib/session/tour";
import { SessionView } from "./session-view";
import { createPlayback, loadChapterFiles, startPlayback } from "@/lib/session/play-session";

/* The real session on the real screen (W5): the bcn-stage core and its stage are real, and the only fakes are the room, the network and the clock.
   What is verified from the screen: the recorded answer is drawn on the page's stage, and «كمّل» (Continue) in a discussion over a waiting comprehension question resumes the explanation
   while the comprehension question is still waiting as it was. */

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
vi.mock("@/lib/session/session-time-client", () => ({
  createSessionTimeClient: () => ({ heartbeat: vi.fn(async () => ({ kind: "reply", reply: { state: "open", secondsLeft: 1000 } })), end: vi.fn(async () => true) }),
}));

type Entry = { student?: "send"; text?: string; topic?: "tutor" | "stage"; message?: Record<string, unknown> };
const entries = stream.entries as Entry[];
const question = entries.find((e) => e.student === "send")!.text!;
const timeline = entries.filter((e) => e.topic);

type Events = { onTutor(raw: unknown): void; onStage(raw: unknown): void };

describe("the Live answer on the Session screen", () => {
  let clock: FakeClock;
  let svgElement: SVGSVGElement;
  let real: Stage;
  let events: Events;
  let sent: { topic: string; message: Record<string, unknown> }[];
  let session: player.Session;

  beforeEach(() => {
    markTourSeen("acc1");
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    vi.stubGlobal("Audio", class { src = ""; onended: (() => void) | null = null; play = vi.fn(async () => {}); pause = vi.fn(); });
    sent = [];
    clock = liveClock();
    const loader = createMemoryLoader(chapterFiles());
    vi.mocked(createPlayback).mockReturnValue({ audio: {}, clock } as never);
    vi.mocked(loadChapterFiles).mockImplementation(async () => ({ stage: stageModule, player, loader, chapter: await player.loadChapter(loader) }) as never);
    vi.mocked(startPlayback).mockImplementation((loaded, options) => {
      svgElement = options.svg;
      const made = createTestStage(options.svg);
      const stage = made.stage;
      real = made.real;
      session = player.createSession({
        stage, clock: options.clock, loader: loaded.loader, chapter: loaded.chapter, lang: "ar",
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
        unlockAudio: () => {}, setSilenced: () => {}, disconnect: () => {},
      };
    });
  });
  afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 5));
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
  const drawn = () => [...svgElement.querySelectorAll("[data-id]")].map((e) => e.getAttribute("data-id")!);
  const topLevel = () => drawn().filter((id) => !id.includes("/"));
  const answerParts = () => drawn().filter((id) => id.startsWith("a1-") && !id.includes("/"));
  const choice = (key: "a" | "b") => screen.getByRole("button", { name: key === "a" ? "Alpha" : "Beta" }) as HTMLButtonElement;

  it("draws the answer over a waiting Checkpoint, and Continue brings back the Scene with the Checkpoint still waiting", async () => {
    render(
      <NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC">
        <SessionView accountId="acc1" courseName="Calculus" courseSlug="calc" chapterNo={3} chapterTitle="الأول" minutes={30} languages={["Arabic", "English"]}
          origins={{ json: "/cdn", media: "https://cdn.example.com" }} minutesRemaining={null} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: ar.Session.open }));
    await userEvent.click(await screen.findByRole("button", { name: ar.Session.begin }));
    await finish();   // intro
    await finish();   // alpha ends: its Checkpoint asks
    await finish();   // and waits
    await userEvent.click(await screen.findByRole("button", { name: "Alpha" }));
    await flush();
    await finish();   // wrong/a
    await finish();   // retry: waits again
    await waitFor(() => expect(session.snapshot().playback?.checkpoint).toMatchObject({ attempt: 2, awaiting: true, disabled: ["a"] }));
    const before = { checkpoint: session.snapshot().playback!.checkpoint, parts: topLevel(), digest: real.digest() };
    expect(before.parts).toContain("cp");
    expect(choice("a").disabled).toBe(true);

    /* the question: the chat panel opens from the bar; a click or key on the box is intent; Send publishes it */
    await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.open }));
    const box = screen.getByRole("textbox", { name: ar.Session.ask.label });
    await userEvent.click(box);
    await userEvent.type(box, question);
    await userEvent.click(screen.getByRole("button", { name: ar.Session.ask.send }));
    await waitFor(() => expect(sent.some((m) => m.topic === "ask")).toBe(true));
    const turn = (sent.find((m) => m.topic === "ask")!.message as { turn: number }).turn;

    /* each message as the room delivers it: the answer's parts appear on the page's own Stage, in step */
    const shown: string[][] = [];
    for (const entry of timeline) {
      act(() => (entry.topic === "tutor" ? events.onTutor : events.onStage)("turn" in entry.message! ? { ...entry.message, turn } : entry.message));
      shown.push(answerParts());
    }
    expect(shown.map((p) => p.length)).toEqual([0, 1, 2, 3, 4, 4]);
    expect(sent.filter((m) => m.topic === "stage")).toHaveLength(1);
    expect(drawn()).toContain("cp");   // the answer is drawn over the Scene, the Checkpoint stays under it

    await userEvent.click(screen.getByRole("button", { name: ar.Session.continue }));
    await waitFor(() => expect(session.snapshot().discussion).toBeNull());
    expect(answerParts()).toEqual([]);
    expect(topLevel()).toEqual(before.parts);
    expect(real.digest()).toEqual(before.digest);
    expect(session.snapshot().phase).toBe("checkpoint");
    expect(session.snapshot().playback!.checkpoint).toEqual(before.checkpoint);
    expect(choice("a").disabled).toBe(true);
    expect(choice("b").disabled).toBe(false);
    expect(screen.queryByRole("button", { name: ar.Session.continue })).toBeNull();
    await userEvent.click(choice("b"));
    expect(session.snapshot().playback!.checkpoint?.awaiting).toBe(false);
  });
});
