// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { chapterBasePath, ContentNotFoundError, createContentLoader, hasBaseContent } from "./content";
import { createSession, DEFAULT_JSON_LOAD_TIMEOUT_MS, loadChapter, LoadTimeoutError } from "@becan/player";
import { chapterFiles, createTestStage, liveClock } from "./live-rig.test-helper";
import { phaseOf } from "./screen-snapshot";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("chapterBasePath", () => {
  it("is the Chapter's base folder on the CDN (ch_{n})", () => {
    expect(chapterBasePath("demo-ifrs", 18)).toBe("courses/demo-ifrs/ch_18/base/");
  });
});

describe("hasBaseContent", () => {
  const cdn = "https://cdn.example.com";
  it("asks the CDN for chapter.json and is false on 404, and on 403 (Bunny's answer for a missing file under some rules)", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 404 }));
    expect(await hasBaseContent(cdn, "demo-ifrs", 18, fetchImpl)).toBe(false);
    expect(fetchImpl).toHaveBeenCalledWith(`${cdn}/courses/demo-ifrs/ch_18/base/chapter.json`, expect.objectContaining({ method: "HEAD" }));
    expect(await hasBaseContent(cdn, "demo-ifrs", 18, async () => new Response(null, { status: 403 }))).toBe(false);
    expect(await hasBaseContent(cdn, "demo-ifrs", 18, async () => new Response(null, { status: 200 }))).toBe(true);
  });
  it("lets the session screen deal with a CDN that is down", async () => {
    expect(await hasBaseContent(cdn, "demo-ifrs", 18, async () => new Response(null, { status: 503 }))).toBe(true);
    expect(await hasBaseContent(cdn, "demo-ifrs", 18, async () => { throw new TypeError("network"); })).toBe(true);
  });
});

describe("createContentLoader", () => {
  const origins = { json: "/cdn", media: "https://cdn.example.com" };

  it("reads JSON from the JSON origin and points audio straight at the media origin", async () => {
    const fetchImpl = vi.fn(async () => json({ format: 3 }));
    const loader = createContentLoader(origins, "demo-ifrs", 18, fetchImpl);
    expect(await loader.json("chapter", "chapter.json")).toEqual({ format: 3 });
    expect(String((fetchImpl.mock.calls[0] as unknown[])[0])).toBe(new URL("/cdn/courses/demo-ifrs/ch_18/base/chapter.json", location.href).href);
    expect(loader.audioUrl("chapter", "five/20261202-0558/intro/ar.mp3"))
      .toBe("https://cdn.example.com/courses/demo-ifrs/ch_18/base/five/20261202-0558/intro/ar.mp3");
    expect(loader.audioUrl("storage", "voices/abdullah-v4/ar/welcome.mp3")).toBe("https://cdn.example.com/voices/abdullah-v4/ar/welcome.mp3");
  });

  it("reads the voices' JSON-free storage root from the same origins, so going direct is config only", async () => {
    const fetchImpl = vi.fn(async () => json({}));
    const direct = createContentLoader({ json: "https://cdn.example.com", media: "https://cdn.example.com" }, "demo-ifrs", 18, fetchImpl);
    await direct.json("chapter", "chapter.json");
    expect(fetchImpl).toHaveBeenCalledWith("https://cdn.example.com/courses/demo-ifrs/ch_18/base/chapter.json", { cache: "no-cache", signal: expect.any(AbortSignal) });
  });

  it.each([404, 403])("rejects a missing file (%i) with ContentNotFoundError, and any other failure with a plain error", async (status) => {
    const missing = createContentLoader(origins, "demo-ifrs", 18, async () => new Response(null, { status }));
    await expect(missing.json("chapter", "chapter.json")).rejects.toBeInstanceOf(ContentNotFoundError);
    const broken = createContentLoader(origins, "demo-ifrs", 18, async () => new Response(null, { status: 502, statusText: "Bad Gateway" }));
    const error = await broken.json("chapter", "chapter.json").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ContentNotFoundError);
  });

  it("asks the server for chapter.json every time, and lets the release files be cached", async () => {
    const seen: [string, RequestCache | undefined][] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push([String(input), init?.cache]);
      return new Response(JSON.stringify({ format: 3 }), { status: 200 });
    });
    const loader = createContentLoader({ json: "/cdn", media: "https://cdn.example.com" }, "demo-ifrs", 18, fetchImpl);
    await loader.json("chapter", "chapter.json");
    await loader.json("chapter", "five-step-model/20261202-1923/lesson.json");
    expect(seen).toEqual([
      [new URL("/cdn/courses/demo-ifrs/ch_18/base/chapter.json", location.href).href, "no-cache"],
      [new URL("/cdn/courses/demo-ifrs/ch_18/base/five-step-model/20261202-1923/lesson.json", location.href).href, undefined],
    ]);
  });
});

describe("the JSON files' time limit (the player's own, through the app loader)", () => {
  afterEach(() => { vi.useRealTimers(); });
  const origins = { json: "/cdn", media: "https://cdn.example.com" };
  /** A pending connection: it does not reply until the signal is aborted, and then it rejects as `fetch` does */
  const hanging = () => vi.fn((_input: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
  }));

  it.each(["chapter.json", "five-step-model/20261202-1923/lesson.json", "five-step-model/20261202-1923/five-steps/ar-standard.json"])(
    "gives up on a stalled %s after the JSON limit, so the opening or a Topic ends in an error instead of hanging",
    async (path) => {
      vi.useFakeTimers();
      const loader = createContentLoader(origins, "demo-ifrs", 18, hanging());
      const caught = loader.json("chapter", path).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(DEFAULT_JSON_LOAD_TIMEOUT_MS - 1);
      let settled = false;
      void caught.then(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await caught).toBeInstanceOf(LoadTimeoutError);
    },
  );

  it("ends the Session core in the connection-lost state when a Lesson's JSON never answers", async () => {
    const files = chapterFiles().chapter;
    const base = "/cdn/courses/acc_101/ch_3/base/";
    const stalled = "lesson-one/20261201-1200/intro/ar.json";
    const fetchImpl = vi.fn((input: unknown, init?: RequestInit) => {
      const path = new URL(String(input), location.href).pathname.slice(base.length);
      if (path === stalled) return hanging()(input, init);
      return Promise.resolve(json(files[path]));
    });
    const loader = createContentLoader(origins, "acc_101", 3, fetchImpl);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const session = createSession({
      stage: createTestStage(svg).stage, clock: liveClock(), loader, chapter: await loadChapter(loader), lang: "ar", pace: "standard", paces: ["standard"], resume: null,
    });
    await session.greet();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const starting = session.start().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(DEFAULT_JSON_LOAD_TIMEOUT_MS - 1);
    expect(session.snapshot()).toMatchObject({ loading: true, error: null });
    await vi.advanceTimersByTimeAsync(1);
    await starting;
    expect(session.snapshot().error).toMatch(/JSON load timed out/);
    expect(session.snapshot().loading).toBe(false);
    expect(phaseOf(session.snapshot())).toBe("cut");
    session.dispose();
  });

  it("keeps the limit running while the player reads the body, which is where a half-sent file stalls", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async (_input: unknown, init?: RequestInit) => {
      const body = new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener("abort", () => controller.error(init.signal!.reason));
        },
      });
      return new Response(body, { status: 200 });
    });
    const loader = createContentLoader(origins, "demo-ifrs", 18, fetchImpl);
    const caught = loader.json("chapter", "chapter.json").catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(DEFAULT_JSON_LOAD_TIMEOUT_MS);
    expect(await caught).toBeInstanceOf(LoadTimeoutError);
  });
});
