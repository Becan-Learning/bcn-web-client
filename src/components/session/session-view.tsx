"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { Session, SessionEvent } from "@becan/player";
import { useRouter } from "@/i18n/navigation";
import { readSessionAllowance } from "@/lib/allowance/client";
import { reachedAllowanceQuota, type UsedUpQuota } from "@/lib/allowance/presentation";
import { isPoisonedChunk, needsPageReload } from "@/lib/session/chapter-files";
import { ContentNotFoundError, type ContentOrigins } from "@/lib/session/content";
import { dataSaverOn, whenIdle } from "@/lib/session/idle";
import { reloadPage } from "@/lib/session/reload-page";
import { openSession, type OpenedSession } from "@/lib/session/open-session";
import { createProgressWriter } from "@/lib/session/progress";
import { createProgressFeed, isSpeaking } from "@/lib/session/screen-snapshot";
import { timeoutSignal } from "@/lib/session/timeouts";
import { useSessionTime } from "./use-session-time";
import {
  getExplanationLanguage,
  getServerExplanationLanguage,
  resolveExplanationLanguage,
  type AvailableLanguages,
  sessionLang,
  setExplanationLanguage,
  subscribeExplanationLanguage,
  type ExplanationLanguage,
} from "@/lib/session/explanation-language";
import { AskTranscript } from "./ask-chat";
import { EndSessionDialog } from "./end-session-dialog";
import { LanguageChoice } from "./language-choice";
import { createPlayback, loadChapterFiles, releasePlayback, warmChapterFiles, type LoadedChapter, type Playback } from "@/lib/session/play-session";
import { RemainingMinutes } from "./remaining-minutes";
import type { SessionActions } from "./session-controls";
import { SessionLayout } from "./session-layout";
import { SessionTour } from "./session-tour";
import { SessionComingSoon, SessionShell as Shell, SessionUsedUp } from "./session-start";
import { createStageSvg } from "./stage-frame";
import { TopBar } from "./top-bar";
import { useRecoverOnReturn } from "./use-recover-on-return";
import { useReducedMotion } from "./use-reduced-motion";
import { useSessionCore } from "./use-session-core";
import { useArrangement } from "./use-session-layout";
import { useSessionScreen } from "./use-session-screen";
import { useSupportHint } from "./use-support-hint";

/* The session screen on the session core (bcn-stage): the lesson is opened with `POST /sessions` and then the chapter is played
   from the greeting to its end. The audio comes from the network on the audio clock, the stage is drawn by the engine, and the comprehension question runs on the device.
   There is no room during the explanation itself: a LiveKit room opens only when the student shows the intent to ask (focusing the typing box or sending, ADR 0003)
   and the tutor comes to it and leaves it idle (`tutor-link.ts`, `ask-flow.ts`). The app provides only the buttons and saves what the core emits
   (the resume point and the pace) through `progress.ts`. */

type SessionViewProps = {
  /** The student's account: the key for "saw the first-lesson tour" on this device */
  accountId: string;
  courseName: string;
  courseSlug: string;
  chapterNo: number;
  chapterTitle: string;
  minutes: number;
  /** The explanation languages available for the chapter (its availability, ADR 0019): one language means no choice and the saved one is not read; two languages mean the choice and the saved one work as before */
  languages: AvailableLanguages;
  /** Where the JSON files are fetched from and where the audio and images are — the server decides it from `CONTENT_CDN_URL` */
  origins: ContentOrigins;
  minutesRemaining: number | null;
};

type Stage = "idle" | "opening" | "playing" | "coming-soon" | "used-up";

export function SessionView(props: SessionViewProps) {
  const { courseSlug, chapterNo, origins, languages } = props;
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const locale = useLocale();
  const router = useRouter();
  const reduce = useReducedMotion();

  const stored = useSyncExternalStore(
    subscribeExplanationLanguage,
    getExplanationLanguage,
    getServerExplanationLanguage,
  );
  /* The choice stays even if storage is blocked; and after the lesson opens it does not change (the stage direction stays fixed with it). The saved one is only written here by the student's own choice:
     a single language is imposed on this chapter and does not touch the saved one. */
  const [picked, setPicked] = useState<ExplanationLanguage | null>(null);
  const [locked, setLocked] = useState<ExplanationLanguage | null>(null);
  const language = locked ?? (picked && languages.includes(picked) ? picked : resolveExplanationLanguage(stored, locale, languages));
  const chooseLanguage = (value: ExplanationLanguage) => {
    if (locked) return;
    setPicked(value);
    setExplanationLanguage(value);
  };

  const [stage, setStage] = useState<Stage>("idle");
  const [failed, setFailed] = useState(false);
  const [quota, setQuota] = useState<UsedUpQuota | null>(null);
  const [playing, setPlaying] = useState<{ loaded: LoadedChapter; opened: OpenedSession; playback: Playback } | null>(null);
  /* The audio element and its clock are created once on the student's tap (the autoplay policy) and stay for the whole lesson, so dead clocks
     do not pile up however many times the session is recreated on top of them */
  const media = useRef<Playback | null>(null);
  useEffect(() => () => {
    if (media.current) releasePlayback(media.current);
  }, []);

  const courseHref = `/c/${courseSlug}`;
  const exit = useCallback(() => router.push(courseHref), [router, courseHref]);

  /* The screen is mounted here while opening is possible (the gates are in the page; "coming soon", exhausted allowance and sign-in do not mount it): the stage module, its fonts and `chapter.json` are warmed up
     in idle time so the tap finds them ready or on the way. No `POST /sessions` here (it opens a lesson and starts the allowance counter): its place is after the tap. No warm-up after opening
     has started, nor with data saving. The network and chapter origins are primitive values so `router.refresh()` does not reschedule. */
  const openStarted = useRef(false);
  const { json: jsonOrigin, media: mediaOrigin } = origins;
  useEffect(() => {
    if (dataSaverOn()) return;
    return whenIdle(() => {
      if (!openStarted.current) warmChapterFiles({ json: jsonOrigin, media: mediaOrigin }, courseSlug, chapterNo);
    });
  }, [jsonOrigin, mediaOrigin, courseSlug, chapterNo]);

  /* A failure that a retry on the same page does not heal (`needsPageReload`) and the page was not reloaded at it because the browser is offline, or the stage module got stuck twice in a row:
     the next tap reloads the page, and this is safe because it is before `POST /sessions`. Offline it does not: the page would not come back, so the retry is tried here */
  const reloadOnRetry = useRef(false);

  /* The fetch before `POST /sessions`: a chapter without `chapter.json` is "coming soon" and no lesson is opened for it */
  const open = async () => {
    if (stage !== "idle") return;
    if (reloadOnRetry.current && navigator.onLine !== false) {
      reloadPage();
      return;
    }
    reloadOnRetry.current = false;
    openStarted.current = true;
    setLocked(language);
    setFailed(false);
    setStage("opening");
    const playback = (media.current ??= createPlayback());
    try {
      const loaded = await loadChapterFiles(origins, courseSlug, chapterNo);
      const outcome = await openSession({ courseId: courseSlug, chapterNumber: chapterNo, language });
      if (outcome.kind === "opened") {
        setPlaying({ loaded, opened: outcome.session, playback });
        setStage("playing");
        return;
      }
      if (outcome.kind === "failed") throw new Error("Opening the session failed");
      setLocked(null);
      if (outcome.kind === "language-not-available") {
        /* The page's availability is stale (ADR 0019): no lesson was opened, and the next attempt reloads the page so it reads the current availability (a single language or "coming soon")
           instead of repeating the same request and being rejected again */
        reloadOnRetry.current = true;
        setFailed(true);
        setStage("idle");
        return;
      }
      if (outcome.kind === "signed-out") {
        router.push(`/sign-in?${new URLSearchParams({ next: `/session/${courseSlug}/${chapterNo}` })}`);
        setStage("idle");
        return;
      }
      if (outcome.kind === "used-up") {
        /* The server may refuse (for example with a minimum to start) while the page saw starting as available: the state is shown from the result itself with the current usage numbers */
        const allowance = await readSessionAllowance(timeoutSignal("allowanceRead"));
        if (!allowance) throw new Error("Allowance unreadable after a used-up refusal");
        setQuota(reachedAllowanceQuota(allowance));
        setStage("used-up");
        return;
      }
      /* Not signed in or the chapter is no longer published: the page is re-read so it redirects or returns 404 */
      setStage("idle");
      router.refresh();
    } catch (error) {
      if (error instanceof ContentNotFoundError) {
        setStage("coming-soon");
        return;
      }
      console.error("Failed to open the session:", error);
      /* A chunk the runtime rejected is not opened without reloading the page (the warm-up failed before the tap or it fails now): the tap itself reloads instead of "جرّب مرة ثانية" (Try again),
         which waits for another tap. No loop: nothing after the reload opens without a tap, so behind every reload there is a tap. And the screen stays "جارٍ التحضير" (Preparing) until
         the reload starts. **The opening does not complete on its own after the reload** (a flag in `sessionStorage`, for example): the student's tap is what unlocks the audio element for playback (Safari requires
         a touch), and an opening with no touch starts the allowance counter with audio that may not play. */
      if (isPoisonedChunk(error) && navigator.onLine !== false) {
        reloadPage();
        return;
      }
      reloadOnRetry.current = needsPageReload(error);
      setLocked(null);
      setFailed(true);
      setStage("idle");
    }
  };

  const supportHint = useSupportHint();

  if (stage === "coming-soon") {
    return <SessionComingSoon courseName={props.courseName} courseSlug={courseSlug} chapterNo={chapterNo} chapterTitle={props.chapterTitle} />;
  }

  if (stage === "used-up" && quota) {
    return <SessionUsedUp courseName={props.courseName} courseSlug={courseSlug} chapterNo={chapterNo} chapterTitle={props.chapterTitle} quota={quota} />;
  }

  if (stage === "playing" && playing) {
    return (
      <Playing
        {...props}
        {...playing}
        language={language}
        supportHint={supportHint}
        onExit={exit}
      />
    );
  }

  const busy = stage === "opening";
  return (
    <Shell reduce={reduce}>
      <TopBar
        phase={busy ? "connecting" : "idle"}
        courseName={props.courseName}
        chapterNo={chapterNo}
        supportHint={supportHint}
        onExit={exit}
      />
      <main className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-y-auto px-5 py-8 md:justify-center md:py-10">
        <p className="text-sm text-ink-2">{t("chapter", { number: number(chapterNo) })}</p>
        <h1 className="mt-2 text-3xl font-bold text-ink md:text-4xl">{props.chapterTitle}</h1>
        {/* The tilde is a Latin symbol adjacent to a number — wrapped in dir="ltr" */}
        <p className="mt-4 text-ink-2">
          {t.rich("duration", {
            count: props.minutes,
            countLabel: number(props.minutes),
            estimate: (chunks) => <span dir="ltr">{chunks}</span>,
          })}
        </p>
        {props.minutesRemaining !== null ? <RemainingMinutes count={props.minutesRemaining} /> : null}
        {languages.length > 1 ? <LanguageChoice value={language} languages={languages} onChange={chooseLanguage} /> : null}
        {failed ? <p role="alert" className="mt-6 leading-base text-ink-2">{t("connectionFailed")}</p> : null}
        <div className="mt-auto pt-8 md:mt-8">
          <button
            type="button"
            onClick={() => void open()}
            disabled={busy}
            aria-busy={busy}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-pill bg-pressable px-8 font-semibold text-on-pressable disabled:opacity-60 md:w-auto"
          >
            {busy ? t("preparingExplanation") : failed ? t("retry") : t("open")}
          </button>
        </div>
      </main>
    </Shell>
  );
}


/** The open lesson: the core (`useSessionCore`), the stage and the whole screen state in one model (`useSessionScreen`), then `SessionLayout`
    arranges it according to the screen (`useArrangement`). The core is created at mount and destroyed at exit, and changing the arrangement does not recreate it. */
function Playing({
  accountId,
  courseName,
  chapterTitle,
  courseSlug,
  chapterNo,
  origins,
  loaded,
  opened,
  playback,
  language,
  supportHint,
  onExit: leaveCourse,
}: SessionViewProps & {
  loaded: LoadedChapter;
  opened: OpenedSession;
  playback: Playback;
  language: ExplanationLanguage;
  supportHint: boolean;
  onExit: () => void;
}) {
  const t = useTranslations("Session");
  const reduce = useReducedMotion();
  /* The full-screen board: a phone flipped to landscape, or with its button in any arrangement (`useFullBoard` in `session-layout.tsx`) */
  const [boardExpanded, setBoardExpanded] = useState(false);
  const media = useArrangement();
  const arrangement = boardExpanded ? "board" : media;
  /* The stage element is created once per lesson and placed in its frame (`StageFrame`) */
  const [svg] = useState(createStageSvg);
  /* The clip's position for the progress line: it follows every frame outside React */
  const [progress] = useState(createProgressFeed);
  const view = useRef<HTMLElement>(null);
  const chatPanel = useRef<HTMLElement>(null);
  /* "أنهِ الحصة؟" (End the lesson?) (W7): the tutor heard the end command and the core asks the screen (`confirm-end`); nothing changes until the student confirms */
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  const confirmOpener = useRef<HTMLElement | null>(null);
  const [write] = useState(() => createProgressWriter(courseSlug, chapterNo));
  /* The lesson time (W3): a heartbeat every 30 seconds and the lesson's end; when the student exits by any button it sends its last heartbeat and then `end` */
  const router = useRouter();
  const signIn = useCallback(
    () => router.push(`/sign-in?${new URLSearchParams({ next: `/session/${courseSlug}/${chapterNo}` })}`),
    [router, courseSlug, chapterNo],
  );
  const time = useSessionTime(opened.sessionId, { onSignedOut: signIn });
  /* The slide question with no words is in the lesson's language, not the interface language: the two texts are from the messages, and the choice is in the lesson's language */
  const explain = useRef({ ar: t("ask.explainThis.ar"), en: t("ask.explainThis.en") });
  /* `signIn` and the two texts follow the router and the language: in refs, not in the effect's dependencies, so the core is not rebuilt because a function's identity changed */
  const signInRef = useRef(signIn);
  useEffect(() => {
    explain.current = { ar: t("ask.explainThis.ar"), en: t("ask.explainThis.en") };
    signInRef.current = signIn;
  });

  /* The stage's aspect ratio from the engine itself (no fixed number here): the frame takes it, and the stage's width in every arrangement is computed from it */
  const { STAGE_W, STAGE_H } = loaded.stage;
  const stageRatio = useMemo(
    () => ({ "--stage-ratio": `${STAGE_W} / ${STAGE_H}`, "--stage-aspect": String(STAGE_W / STAGE_H) }) as CSSProperties,
    [STAGE_W, STAGE_H],
  );

  /* What the core emits: to the server (`write`) and to the lesson time, and `confirm-end` opens the confirmation dialog. Stable identity for the whole lesson */
  const onCoreEvent = useCallback((event: SessionEvent) => {
    if (event.type === "confirm-end") {
      /* Whoever had focus when the dialog opened gets focus back when it closes */
      if (!confirmOpener.current) confirmOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setConfirmingEnd(true);
    }
    write(event);
    time.handleEvent(event);
  }, [write, time]);
  const onCoreStopping = useCallback(() => setConfirmingEnd(false), []);
  const core = useSessionCore({
    loaded, playback, svg, progress, language, origins, courseSlug, chapterNo, opened, time,
    explainThis: explain, signIn: signInRef, onEvent: onCoreEvent, onStopping: onCoreStopping,
  });
  const { snapshot, session, resumeIfEnding } = core;

  const onExit = useCallback(() => {
    /* Exit while the core is ending the lesson with `time-up`: the `end` event is lost with the teardown, so the current resume point is saved here */
    const resume = resumeIfEnding();
    if (resume) write({ type: "resume-point", resume });
    time.leave();
    leaveCourse();
  }, [time, write, leaveCourse, resumeIfEnding]);

  const retry = core.retry;
  const actions = useMemo<SessionActions>(() => {
    const run = (fn: (s: Session) => unknown) => {
      const s = session.current;
      if (!s) return;
      Promise.resolve(fn(s)).catch((error) => console.error("Session command failed:", error));
    };
    return {
      start: () => run((s) => s.start()),
      continue: () => run((s) => s.continue()),
      startOver: () => run((s) => s.startOver()),
      togglePause: () => run((s) => (isSpeaking(s.snapshot()) ? s.pause() : s.resume())),
      skip: () => run((s) => s.skip()),
      jump: async (to) => {
        const s = session.current;
        if (!s) return false;
        try {
          await s.jump(to);
          return true;
        } catch (error) {
          console.error("Session jump failed:", error);
          return false;
        }
      },
      back: () => run((s) => s.back()),
      setPace: (pace) => run((s) => s.setPace(pace)),
      restartTopic: () => run((s) => s.restartTopic()),
      answerChoice: (key) => run((s) => s.answerChoice(key)),
      answerNumber: (value, text) => run((s) => s.answerNumber(value, text)),
      retry,
      backToCourse: onExit,
    };
  }, [onExit, retry, session]);

  /* The disconnection bar presses «حاول مرة ثانية» (Try again) on its own when the network returns (`online`) or the tab becomes visible again, once per return, except while the student is in a discussion (`discussion`, with
     the live answer in it): the answer is not cut by rebuilding the core */
  useRecoverOnReturn(snapshot?.error != null, actions.retry, snapshot?.discussion != null);

  const lang = sessionLang(language);
  const { screen, tourReady } = useSessionScreen({
    course: { name: courseName, slug: courseSlug, chapterNo, chapterTitle, jsonOrigin: origins.json },
    loaded,
    secondsAtOpen: opened.secondsLeft,
    lang,
    supportHint,
    arrangement,
    board: { expanded: boardExpanded, setExpanded: setBoardExpanded },
    svg,
    progress,
    chatPanel,
    core,
    actions,
    confirmEnd: (opener) => {
      confirmOpener.current = opener;
      setConfirmingEnd(true);
    },
    leave: onExit,
  });

  return (
    <Shell reduce={reduce} style={stageRatio} board={arrangement === "board"}>
      <SessionLayout screen={screen} view={view} chatPanel={chatPanel} />
      {/* The permanent announcement region: drawn throughout the lesson outside the panel, so every new line is announced even if the panel opened with it or was folded */}
      <AskTranscript turns={core.askState.turns} lang={lang} announce />
      <SessionTour accountId={accountId} root={view} ready={tourReady} />
      <EndSessionDialog
        open={confirmingEnd && !snapshot?.ended}
        onCancel={() => setConfirmingEnd(false)}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          /* The element that had focus if it remains, otherwise the «وقّف» (Pause) button (it went away when the screen changed) */
          const opener = confirmOpener.current;
          confirmOpener.current = null;
          const target = opener?.isConnected && opener !== document.body ? opener : document.querySelector<HTMLElement>("[data-session-pause]");
          target?.focus();
        }}
        onConfirm={() => {
          /* The student's own exit: the last heartbeat then `end` with reason `student` (`onExit`); the tutor's room is closed when the screen is torn down */
          setConfirmingEnd(false);
          onExit();
        }}
      />
    </Shell>
  );
}
