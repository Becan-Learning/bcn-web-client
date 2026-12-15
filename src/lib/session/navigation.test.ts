// @vitest-environment jsdom
import { createStage } from "@becan/stage";
import { createSession, loadChapter, type Pace, type ResumePoint, type Session, type SessionEvent } from "@becan/player";
import { createFakeClock, createMemoryLoader } from "@becan/player/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createProgressWriter } from "./progress";

/* Navigating the Chapter, saving and resuming on the real core (bcn-stage 0.3.0 bundled), not a fake of it:
   what the jumps and Pace changes emit passes to `createProgressWriter` and becomes actual `PUT` requests, and what was saved
   opens the next session (`POST /sessions` returns it) so the greeting resumes from it. The server here is a request memory and nothing more. */

const callout = (id: string, text: string) =>
  ({ op: "add", kind: "callout", id, meaning: id, props: { box: [40, 40, 500], role: "note", text } });
const track = (lesson: string, topic: string, lang: string, pace: string) => ({
  format: 3, lesson, topic, lang, pace, audio: `${lang}-${pace}.mp3`, duration_ms: 2000,
  sentences: [[0, 1800, `${topic} in ${pace}.`]], ops: [{ t: 0, ...callout(`co-${topic}`, topic) }],
});

function lessonFiles(slug: string, release: string, topics: string[]) {
  const files: Record<string, unknown> = {
    "lesson.json": {
      format: 3, lesson: slug, release, title: { ar: slug, en: slug }, voice_key: "v", stage: "0.3.0", images: [],
      topics: topics.map((t) => ({ slug: t, title: { ar: t, en: t }, checkpoint: false, duration_ms: {}, slides: [] })),
    },
  };
  for (const lang of ["ar", "en"]) {
    files[`intro/${lang}.json`] = { format: 3, lesson: slug, lang, audio: `${lang}.mp3`, duration_ms: 2000, sentences: [[0, 1800, "Intro."]] };
    for (const topic of topics) for (const pace of ["detailed", "standard", "revision"]) files[`${topic}/${lang}-${pace}.json`] = track(slug, topic, lang, pace);
  }
  return files;
}

/** A Chapter of two lessons: `one` (a, b) and `two` (c) */
function chapterFiles() {
  const files: Record<string, unknown> = {
    "chapter.json": {
      format: 3, course_id: "calc", chapter_id: "ch_3",
      lessons: [{ slug: "one", title: { ar: "one", en: "one" }, release: "20261201-1200" }, { slug: "two", title: { ar: "two", en: "two" }, release: "20261201-1300" }],
    },
  };
  for (const [path, file] of Object.entries(lessonFiles("one", "20261201-1200", ["a", "b"]))) files[`one/20261201-1200/${path}`] = file;
  for (const [path, file] of Object.entries(lessonFiles("two", "20261201-1300", ["c"]))) files[`two/20261201-1300/${path}`] = file;
  return { chapter: files, storage: {} };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The server: what was written by `PUT /me/progress` and `PUT /me/pace` in order, and it returns what `POST /sessions` returns. */
function backend() {
  const puts: { path: string; body: unknown }[] = [];
  const fetchImpl = vi.fn(async (path: unknown, init?: RequestInit) => {
    puts.push({ path: String(path), body: JSON.parse(String(init?.body)) });
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  return {
    puts,
    writer: createProgressWriter("calc", 3, fetchImpl),
    /** What `POST /sessions` returns at the next opening: the last resume point and the last Pace written */
    opened(): { resume: ResumePoint; pace: Pace } {
      const progress = puts.filter((p) => p.path === "/api/v1/me/progress/calc/3").at(-1)?.body as ResumePoint | undefined;
      const pace = puts.filter((p) => p.path === "/api/v1/me/pace").at(-1)?.body as { pace: Pace } | undefined;
      return { resume: progress ?? null, pace: pace?.pace ?? "standard" };
    },
  };
}

type Rig = { session: Session; events: SessionEvent[]; advanceClip: () => Promise<void> };

const stubMeasure = (text: string, size: number) => text.length * size * 0.55;
const stubTypeset = (tex: string) => ({ w: tex.length * 600, h: 1000, paths: [], texts: [] });

/** A new session on the real core, passing its events to the progress writer. */
async function openSession(server: ReturnType<typeof backend>, opened = server.opened()): Promise<Rig> {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  document.body.appendChild(svg);
  const stage = createStage(svg, { dir: "ltr", measure: stubMeasure, typeset: stubTypeset });
  const loader = createMemoryLoader(chapterFiles());
  const clock = createFakeClock({}, 1000);
  const session = createSession({ stage, clock, loader, chapter: await loadChapter(loader), lang: "en", pace: opened.pace, paces: ["detailed", "standard", "revision"], resume: opened.resume });
  const events: SessionEvent[] = [];
  session.onEvent((event) => { events.push(event); server.writer(event); });
  return {
    session, events,
    advanceClip: async () => { clock.advance(clock.durationMs - clock.positionMs); await flush(); await flush(); },
  };
}

const sent = (server: ReturnType<typeof backend>) => server.puts.map((p) => [p.path, p.body]);
const progress = (lesson: string, topic: string, finished = false) => ["/api/v1/me/progress/calc/3", { lesson, topic, finished }];

afterEach(() => { document.body.innerHTML = ""; });

describe("Jumps and Pace changes reach the backend, and the next Greeting resumes from them", () => {
  it("writes the Resume point at the Topic a Jump lands on, not for a Lesson start until its first Topic starts", async () => {
    const server = backend();
    const { session, advanceClip } = await openSession(server);
    await session.greet();
    await session.start();
    await advanceClip();
    await vi.waitFor(() => expect(sent(server)).toEqual([progress("one", "a")]));

    await session.jump({ lesson: "two", topic: "c" });
    await vi.waitFor(() => expect(sent(server)).toEqual([progress("one", "a"), progress("two", "c")]));

    /* «الدرس من بدايته» (The lesson from its beginning): an introduction with no topic, so no write until its first topic starts */
    await session.jump({ lesson: "one" });
    expect(session.snapshot()).toMatchObject({ phase: "intro", lesson: "one", topic: null });
    await flush();
    expect(sent(server)).toEqual([progress("one", "a"), progress("two", "c")]);
    await advanceClip();
    await vi.waitFor(() => expect(sent(server)).toEqual([progress("one", "a"), progress("two", "c"), progress("one", "a")]));
  });

  it("writes the Pace on every change, and the Topic playing keeps its Pace until it is restarted", async () => {
    const server = backend();
    const { session } = await openSession(server);
    await session.greet();
    await session.jump({ lesson: "one", topic: "a" });
    expect(session.snapshot()).toMatchObject({ pace: "standard", topicPace: "standard" });

    session.setPace("revision");
    await vi.waitFor(() => expect(sent(server).at(-1)).toEqual(["/api/v1/me/pace", { pace: "revision" }]));
    /* The current view at its Pace: the «أعد هذا الموضوع» (Repeat this topic) button shows from their difference */
    expect(session.snapshot()).toMatchObject({ pace: "revision", topicPace: "standard" });

    expect(await session.restartTopic()).toBe(true);
    expect(session.snapshot()).toMatchObject({ pace: "revision", topicPace: "revision", topic: "a" });
    /* No second Pace write for repeating the topic */
    expect(sent(server).filter(([path]) => path === "/api/v1/me/pace")).toHaveLength(1);
  });

  it("applies a new Pace from the next Topic without touching the one playing", async () => {
    const server = backend();
    const { session, advanceClip } = await openSession(server);
    await session.greet();
    await session.jump({ lesson: "one", topic: "a" });
    session.setPace("detailed");
    expect(session.snapshot()).toMatchObject({ topic: "a", topicPace: "standard", pace: "detailed" });
    await advanceClip();
    expect(session.snapshot()).toMatchObject({ topic: "b", topicPace: "detailed", pace: "detailed" });
  });

  it("a returning student's Greeting resumes at the last Jump, in the last Pace, on a new device", async () => {
    const server = backend();
    const first = await openSession(server);
    await first.session.greet();
    await first.session.start();
    await first.session.jump({ lesson: "two", topic: "c" });
    first.session.setPace("revision");
    await vi.waitFor(() => expect(server.opened()).toEqual({ resume: { lesson: "two", topic: "c", finished: false }, pace: "revision" }));
    first.session.dispose();

    const second = await openSession(server);
    await second.session.greet();
    expect(second.session.snapshot()).toMatchObject({
      phase: "greeting", lesson: "two", pace: "revision", resume: { lesson: "two", topic: "c", finished: false },
      playback: { greeting: { clip: "welcome-back", resumeTopic: "c" } },
    });
    expect(await second.session.continue()).toBe(true);
    expect(second.session.snapshot()).toMatchObject({ phase: "topic", lesson: "two", topic: "c", topicPace: "revision" });
    /* A resume that does not write what is already the resume point */
    expect(second.events).toEqual([]);
  });

  it("a finished Chapter greets with the review, and a Jump from the Greeting lets the student pick any Lesson", async () => {
    const server = backend();
    const finished = await openSession(server, { resume: { lesson: "two", topic: "c", finished: true }, pace: "standard" });
    await finished.session.greet();
    expect(finished.session.snapshot()).toMatchObject({ phase: "greeting", lesson: "two", playback: { greeting: { clip: "chapter-review" } } });
    /* «تابع» (Continue) is not shown and the Chapter is finished; jumping to a lesson is the way */
    expect(await finished.session.jump({ lesson: "one" }).then(() => finished.session.snapshot())).toMatchObject({ phase: "intro", lesson: "one", topic: null });
    await finished.advanceClip();
    expect(finished.session.snapshot()).toMatchObject({ phase: "topic", lesson: "one", topic: "a" });
    /* `finished` never returns to false: what is written after the jump stays finished */
    await vi.waitFor(() => expect(sent(server)).toEqual([progress("one", "a", true)]));
  });

  it("offers no Back after a button Jump, but does after a Jump the front door makes, and returns there", async () => {
    const server = backend();
    const { session } = await openSession(server);
    await session.greet();
    await session.jump({ lesson: "one", topic: "b" });
    await session.jump({ lesson: "two", topic: "c" });
    expect(session.snapshot().back).toBeNull();

    session.tutor({ type: "control", turn: 1, via: "front_door", action: "jump", target: { lesson: "one", topic: "b" } });
    await vi.waitFor(() => expect(session.snapshot().back).toEqual({ lesson: "two", topic: "c" }));
    expect(await session.back()).toBe(true);
    expect(session.snapshot()).toMatchObject({ lesson: "two", topic: "c", back: null });
    await vi.waitFor(() => expect(sent(server).at(-1)).toEqual(progress("two", "c")));
  });
});
