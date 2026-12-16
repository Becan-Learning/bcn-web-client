"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import type { Session, SessionEvent } from "@becan/player";
import { useRouter } from "@/i18n/navigation";
import { createProgressWriter } from "@/lib/session/progress";
import { createProgressFeed, isSpeaking } from "@/lib/session/screen-snapshot";
import { sessionLang, type ExplanationLanguage } from "@/lib/session/explanation-language";
import type { OpenedSession } from "@/lib/session/open-session";
import type { LoadedChapter, Playback } from "@/lib/session/play-session";
import { AskTranscript } from "./ask-chat";
import { AskStatusAnnouncer } from "./ask-composer";
import { EndSessionDialog } from "./end-session-dialog";
import { LateLoadFailed } from "./late-load-failed";
import type { SessionActions } from "./session-controls";
import { SessionLayout } from "./session-layout";
import { SessionTour } from "./session-tour";
import { SessionShell as Shell } from "./session-start";
import type { SessionViewProps } from "./session-view";
import { createStageSvg } from "./stage-frame";
import { useRecoverOnReturn } from "./use-recover-on-return";
import { useReducedMotion } from "./use-reduced-motion";
import { useSessionCore } from "./use-session-core";
import { useLayoutClass, type Arrangement } from "./use-session-layout";
import { useSessionScreen } from "./use-session-screen";
import { useSessionTime } from "./use-session-time";

/** The open lesson: the core (`useSessionCore`), the stage and the whole screen state in one model (`useSessionScreen`), then `SessionLayout`
    arranges it according to the screen (`useLayoutClass`). The core is created at mount and destroyed at exit, and changing the arrangement does not recreate it. */
export function Playing({
  accountId,
  courseName,
  chapterTitle,
  courseSlug,
  chapterNo,
  liveAnswersResetsAt,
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
  /* The full-screen board: only with its button, from any layout (`useFullBoard` in `use-full-board.ts`). The layout class under it goes on changing with the viewport */
  const [boardExpanded, setBoardExpanded] = useState(false);
  const layout = useLayoutClass();
  const arrangement: Arrangement = boardExpanded ? "board" : layout;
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
  const { snapshot, session } = core;

  const onExit = useCallback(() => {
    time.leave();
    leaveCourse();
  }, [time, leaveCourse]);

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
    opened,
    liveAnswersResetsAt,
    lang,
    supportHint,
    layout,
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
    <Shell reduce={reduce} style={stageRatio} board={boardExpanded}>
      <SessionLayout screen={screen} view={view} chatPanel={chatPanel} />
      {/* The permanent announcement region: drawn throughout the lesson outside the panel, so every new line is announced even if the panel opened with it or was folded */}
      <AskTranscript turns={core.askState.turns} lang={lang} announce />
      {/* The same for the «اسأل» (Ask) status, which is seen in the panel alone */}
      {core.ask ? <AskStatusAnnouncer flow={core.ask.flow} link={core.ask.link} /> : null}
      {/* The room contract did not load: «اسأل» (Ask) stays off for the lesson, so the existing connection-failed message and a reload button sit below the top bar (the reload is the student's click) */}
      {core.askLoadFailed ? (
        <div className="absolute inset-x-3 top-16 z-30 mx-auto w-fit max-w-full rounded-lg border border-line bg-surface-3 p-3 text-sm shadow-lift">
          <LateLoadFailed />
        </div>
      ) : null}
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
