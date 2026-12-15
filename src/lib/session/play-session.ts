import { createWebAudioClock, type AudioClock, type Session, type SessionEvent } from "@becan/player";
import { createChapterFiles, type LoadedChapter } from "./chapter-files";
import { contentImageUrl, type ContentOrigins } from "./content";
import type { OpenedSession } from "./open-session";
import { directionOf } from "@/i18n/direction";
import { sessionLang, type ExplanationLanguage } from "./explanation-language";
import { SILENT_WAV } from "./silent-wav";

/* Wiring the session to the browser: the session core and the stage come from the bcn-stage release bundled in `vendor/`
   (ADR 0014). The stage module is not loaded with the page — it carries MathJax and its chunk is about 600 KB compressed — but is warmed up when the screen mounts and opening is possible
   (`warmChapterFiles`) or is loaded on press (`loadChapterFiles`); the logic is in `lib/session/chapter-files.ts`.
   The core does not know the server: the events it emits pass to `createProgressWriter`. */

type Stage = import("@becan/stage").Stage;

export type { LoadedChapter };

/** The stage fonts are served by the app from `public/stage-fonts/<bcn-stage version>/` (updated by `scripts/update-stage.sh`): the folder is named after the bundled engine's version (from
    `package.json`, injected by `next.config.ts`) so a new engine does not read old fonts from the browser cache. A failed load is not kept in the bundle: the next attempt retries the failed faces. */
export const STAGE_FONTS_URL = `/stage-fonts/${process.env.NEXT_PUBLIC_STAGE_VERSION}/`;

const files = createChapterFiles({
  importStage: () => import("@becan/stage"),
  importPlayer: () => import("@becan/player"),
  fontsUrl: STAGE_FONTS_URL,
});

/** Loads the two modules, the stage fonts and `chapter.json` on press (what was warmed is shared, not downloaded again). Rejects with `ContentNotFoundError` if the Base content is not published. */
export const loadChapterFiles = files.load;

/** Starts loading what the press needs without waiting for it and without throwing. It does not send `POST /sessions`. */
export const warmChapterFiles = files.warm;

/** The dark stage: the session surface. Its direction comes from the Explanation language, not the interface language. */
export function startPlayback(
  loaded: LoadedChapter,
  options: {
    svg: SVGSVGElement;
    clock: AudioClock;
    language: ExplanationLanguage;
    opened: Pick<OpenedSession, "pace" | "paces" | "resume" | "liveAnswers">;
    origins: ContentOrigins;
    courseId: string;
    onEvent: (event: SessionEvent) => void;
    /** The stage that was drawn in the page, so the screen can ask it `tapAt` (no side effect) and show the hand pointer over the tappable parts */
    onStage?: (stage: Stage) => void;
  },
): Session {
  const { stage: engine, player } = loaded;
  const lang = sessionLang(options.language);
  let session: Session | null = null;
  const stage = engine.createStage(options.svg, {
    dir: directionOf(lang),
    theme: "dark",
    images: (id) => {
      const image = session?.snapshot().manifest?.images.find((i) => i.id === id);
      return image && { w: image.w, h: image.h, url: contentImageUrl(options.origins.media, options.courseId, id) };
    },
  });
  options.onStage?.(stage);
  session = player.createSession({
    stage,
    clock: options.clock,
    loader: loaded.loader,
    chapter: loaded.chapter,
    lang,
    pace: options.opened.pace,
    paces: options.opened.paces,
    resume: options.opened.resume,
    liveAnswers: options.opened.liveAnswers,
  });
  session.onEvent(options.onEvent);
  return session;
}

/** The audio element and its clock: created once per open session, and the element is unlocked in the student's press. */
export type Playback = {
  audio: HTMLAudioElement;
  clock: AudioClock;
};

export function createPlayback(): Playback {
  const audio = new Audio();
  /* A short silent clip in the very press of «افتح الحصة» (Open the session), so the element stays unlocked for playback after the network wait (Safari
     requires this). A failure does no harm: the first playback tries again on the student's press. */
  audio.src = SILENT_WAV;
  audio.play().catch(() => undefined);
  /* The clock bounds its own loads and stalls (30 s, `LoadTimeoutError`), so the core ends a load that never answers in the connection-lost state */
  const clock = createWebAudioClock(audio);
  return { audio, clock };
}

/** Stops the audio and detaches the source when the session is left. */
export function releasePlayback({ audio, clock }: Playback) {
  /* A load still in flight would reject at the clock's deadline thirty seconds after the student left, into a command nobody waits on (an error log with no owner).
     A newer load ends it at once and quietly (`LoadSupersededError`, which the core treats as ended, not failed); that newer load is dropped with the source */
  clock.load(SILENT_WAV).catch(() => undefined);
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
}
