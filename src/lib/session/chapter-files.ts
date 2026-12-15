import type { ChapterManifest, Loader } from "@becan/player";
import { createContentLoader, type ContentOrigins } from "./content";
import { StepTimeoutError, withDeadline } from "./timeouts";

/* What opening the session needs before `POST /sessions`: the stage module (one chunk of about 600 KB compressed, and nothing precedes loading it), its fonts, and `chapter.json`.
   The core (`@becan/player`) is already in the page bundle (`play-session.ts` imports it statically for the audio clock), so it has no chunk to warm.

   They are warmed when the screen is mounted and the student can open a session (`warm`), so the press finds what it needs ready or on the way. **`POST /sessions` is not here and is not sent
   before the press**: it opens a session and starts the grant counter. Each resource has one promise shared between the warm-up and the press, so nothing is downloaded twice. What happens if what the warm-up started does not complete
   differs by resource:
   - `chapter.json` (fetched with an abort signal): if the warm-up fails or times out, the press repeats it with a new fetch and its full timeout (once), so a press does not fail because
     the warm-up started some time before it;
   - the stage module and its fonts (neither can be cancelled): the press's timeout only stops waiting, and the load keeps running in the runtime, so the next attempt on the page
     joins it and does not start from zero; a timeout twice in a row is healed only by reloading the page (`needsPageReload`);
   - a chunk the runtime rejected (`ChunkLoadError`): the runtime has already retried it once (Next 16.5) and a deploy may have removed it, so `import()` is not repeated for it (see `isPoisonedChunk`) and the press reloads the page. */

type StageModule = typeof import("@becan/stage");
type PlayerModule = typeof import("@becan/player");

export type LoadedChapter = {
  stage: StageModule;
  player: PlayerModule;
  loader: Loader;
  chapter: ChapterManifest;
};

/** The maximum age of `chapter.json` for reuse in the press. Every publish points the lessons to new versions (see `createContentLoader`), so an old copy is not reused
    as long as the student stays on the screen: after a minute it is fetched again. The lesson versions themselves do not change, so a copy a minute old opens valid content. */
export const CHAPTER_FRESH_MS = 60_000;

export type ChapterFilesDeps = {
  importStage: () => Promise<StageModule>;
  importPlayer: () => Promise<PlayerModule>;
  /** The stage fonts folder (`public/stage-fonts/<bcn-stage version>/`, `STAGE_FONTS_URL`) */
  fontsUrl: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

type Entry<T> = { promise: Promise<T>; startedAt: number; speculative: boolean; rejected: boolean };

/**
 * A resource with one shared promise. `warm` starts it as a warm-up, and `get` shares it if it is running or fresh, or starts it.
 *
 * - A promise that was rejected is cleared from its place so it does not stay rejected forever, except the poisoned chunk (`isPoisonedChunk`): a second `import()` would repeat a failed retry, so it stays rejected here
 *   and its rejection reaches the press at once.
 * - If what the warm-up started is rejected and the press was waiting for it, the press tries once on its own (a fresh load it owns) and then shows its own failure.
 * - The `bound` timeout is on the waiting, not on the promise: the promise is not rejected by it, so it stays in place with the load running, and the next attempt joins it.
 */
function createSlot<T>(now: () => number, maxAgeMs: number) {
  let entry: Entry<T> | null = null;
  const usable = (e: Entry<T> | null): e is Entry<T> => e !== null && now() - e.startedAt <= maxAgeMs;
  const start = (load: () => Promise<T>, speculative: boolean): Entry<T> => {
    const made: Entry<T> = { promise: Promise.resolve().then(load), startedAt: now(), speculative, rejected: false };
    entry = made;
    made.promise.then(undefined, (error: unknown) => {
      made.rejected = true;
      if (entry === made && !isPoisonedChunk(error)) entry = null;
    });
    return made;
  };
  return {
    /** Never rejects; returns the value or `undefined` */
    warm(load: () => Promise<T>): Promise<T | undefined> {
      const e = usable(entry) ? entry : start(load, true);
      return e.promise.then((value) => value, () => undefined);
    },
    get(load: () => Promise<T>, bound: (work: Promise<T>) => Promise<T> = (work) => work): Promise<T> {
      const consume = async (e: Entry<T>): Promise<T> => {
        try {
          return await bound(e.promise);
        } catch (error) {
          /* The fetch the warm-up started has ended (it failed or hit its own timeout), so the press gets its own load with its full timeout; the press's waiting timeout (the promise was not rejected) is not repeated */
          if (e.rejected && e.speculative && !isPoisonedChunk(error)) return consume(start(load, false));
          throw error;
        }
      };
      return consume(usable(entry) ? entry : start(load, false));
    },
  };
}

export function createChapterFiles(deps: ChapterFilesDeps) {
  const now = deps.now ?? Date.now;
  const engine = createSlot<StageModule>(now, Infinity);
  /* The Chapter whose key was observed: a change of Chapter or origin starts a new promise */
  let keyed: { key: string; slot: ReturnType<typeof createSlot<{ loader: Loader; chapter: ChapterManifest }>> } | null = null;
  /* How many times the press timed out for each resource that cannot be cancelled, in a row: after the second, a third wait on the same page does not heal it */
  const stalls = { engine: 0, fonts: 0 };

  const chapterSlot = (origins: ContentOrigins, courseId: string, chapterNumber: number) => {
    const key = `${origins.json}|${origins.media}|${courseId}|${chapterNumber}`;
    if (keyed?.key !== key) keyed = { key, slot: createSlot(now, CHAPTER_FRESH_MS) };
    const load = async () => {
      const player = await deps.importPlayer();
      const loader = createContentLoader(origins, courseId, chapterNumber, deps.fetchImpl);
      return { loader, chapter: await player.loadChapter(loader) };
    };
    return { slot: keyed.slot, load };
  };

  /* The press's timeout on a resource that cannot be cancelled, and counting consecutive timeouts: whatever completed or failed without a timeout restarts the count */
  const limit = <T>(step: "engine" | "fonts", work: Promise<T>): Promise<T> =>
    withDeadline(step, work).then(
      (value) => {
        stalls[step] = 0;
        return value;
      },
      (error: unknown) => {
        if (!(error instanceof StepTimeoutError)) {
          stalls[step] = 0;
          throw error;
        }
        stalls[step] += 1;
        throw stalls[step] >= 2 ? new StepTimeoutError(step, error.ms, true) : error;
      },
    );

  /* The stage module then its fonts, from the same bundle: it keeps the load promise in flight so all calls share it (the twelve files are requested once), and clears it on
     failure so the request is repeated. `bound` is the press's timeout (the warm-up has none) */
  const withFonts = async (stage: StageModule, bound: typeof limit = (_step, work) => work) => {
    await bound("fonts", Promise.resolve().then(() => stage.loadStageFonts(deps.fontsUrl)));
    return stage;
  };

  return {
    /** Starts what the press needs without waiting for it: `chapter.json`, then the stage module, then its fonts. Does not throw or reject. */
    warm(origins: ContentOrigins, courseId: string, chapterNumber: number): void {
      const { slot, load } = chapterSlot(origins, courseId, chapterNumber);
      void slot.warm(load);
      void engine
        .warm(deps.importStage)
        .then((stage) => (stage ? withFonts(stage) : undefined))
        .catch(() => undefined);
    },

    /**
     * Loads the two modules, the stage fonts and `chapter.json`. Rejects with `ContentNotFoundError` if the Base content is not published, with `StepTimeoutError` if the
     * stage module or its fonts hang (`import()` and `FontFace.load()` cannot be cancelled, so their waiting is abandoned), with `ChunkLoadError` if the runtime rejected the chunk, and with another error
     * if the fetch failed (JSON files have an abort signal in `createContentLoader`) or the `format` is not one the player runs. The Chapter and the stage run together:
     * a missing content shows without waiting for the chunk.
     */
    async load(origins: ContentOrigins, courseId: string, chapterNumber: number): Promise<LoadedChapter> {
      const { slot, load } = chapterSlot(origins, courseId, chapterNumber);
      const files = slot.get(load);
      const stage = engine
        .get(deps.importStage, (work) => limit("engine", work))
        .then((module) => withFonts(module, limit));
      const [loaded, module] = await Promise.all([files, stage]);
      return { stage: module, player: await deps.importPlayer(), loader: loaded.loader, chapter: loaded.chapter };
    },
  };
}

/**
 * Did the runtime reject the chunk? On Next 16.5 Turbopack retries a failed chunk once and then forgets it (on 16.1.1 it kept the rejection for the life of the page), but the retry has
 * already failed when `ChunkLoadError` reaches us and a deploy may have removed the old build's chunks, so only reloading the page is certain to fix it (docs/STATE.md, pitfall 11).
 */
export function isPoisonedChunk(error: unknown): boolean {
  return error instanceof Error && error.name === "ChunkLoadError";
}

/**
 * Is this failure not healed by a second attempt on the same page? The poisoned chunk (`isPoisonedChunk`), or a timeout of the stage module or its fonts that came twice
 * in a row (`StepTimeoutError.repeated`). **One timeout is not enough**: a slow chunk that does arrive stays running in the runtime, so an attempt on the same
 * page joins its promise and finishes, whereas a reload wipes what was downloaded of it and starts from zero (and on a link slower than about 90 kbit/s the session never opens).
 * Hung stage fonts are kept by the bundle with their pending promise, so the attempt joins it as well. A fonts failure by rejection is healed by the attempt (the bundle clears its promise).
 */
export function needsPageReload(error: unknown): boolean {
  if (error instanceof StepTimeoutError) return error.repeated && (error.step === "engine" || error.step === "fonts");
  return isPoisonedChunk(error);
}
