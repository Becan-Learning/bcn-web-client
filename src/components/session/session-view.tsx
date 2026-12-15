"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { readSessionAllowance } from "@/lib/allowance/client";
import { reachedAllowanceQuota, type UsedUpQuota } from "@/lib/allowance/presentation";
import { isPoisonedChunk, needsPageReload } from "@/lib/session/chapter-files";
import { ContentNotFoundError, type ContentOrigins } from "@/lib/session/content";
import { dataSaverOn, whenIdle } from "@/lib/session/idle";
import { reloadPage } from "@/lib/session/reload-page";
import { openSession, type OpenedSession } from "@/lib/session/open-session";
import { timeoutSignal } from "@/lib/session/timeouts";
import {
  getExplanationLanguage,
  getServerExplanationLanguage,
  resolveExplanationLanguage,
  type AvailableLanguages,
  setExplanationLanguage,
  subscribeExplanationLanguage,
  type ExplanationLanguage,
} from "@/lib/session/explanation-language";
import { LanguageChoice } from "./language-choice";
import { createPlayback, loadChapterFiles, releasePlayback, warmChapterFiles, type LoadedChapter, type Playback } from "@/lib/session/play-session";
import { Playing } from "./session-playing";
import { RemainingMinutes } from "./remaining-minutes";
import { SessionComingSoon, SessionShell as Shell, SessionUsedUp } from "./session-start";
import { TopBar } from "./top-bar";
import { useReducedMotion } from "./use-reduced-motion";
import { useSupportHint } from "./use-support-hint";

/* The session screen on the session core (bcn-stage): the lesson is opened with `POST /sessions` and then the chapter is played
   from the greeting to its end. The audio comes from the network on the audio clock, the stage is drawn by the engine, and the comprehension question runs on the device.
   There is no room during the explanation itself: a LiveKit room opens only when the student shows the intent to ask (focusing the typing box or sending, ADR 0003)
   and the tutor comes to it and leaves it idle (`tutor-link.ts`, `ask-flow.ts`). The app provides only the buttons and saves what the core emits
   (the resume point and the pace) through `progress.ts`. */

export type SessionViewProps = {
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
