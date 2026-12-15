"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Session, SessionEvent, SessionSnapshot } from "@becan/player";
import type { Stage as StageEngine } from "@becan/stage";
import type { AskState } from "@/lib/session/ask-flow";
import type { ExplanationLanguage } from "@/lib/session/explanation-language";
import type { OpenedSession } from "@/lib/session/open-session";
import type { LoadedChapter, Playback } from "@/lib/session/play-session";
import { startSessionCore, type CoreAsk, type CoreProgress, type CoreSetup } from "@/lib/session/session-core";
import { useAskState } from "./use-ask-state";

/* `useSessionCore` binds the core (`startSessionCore`, `lib/session/session-core.ts`) to the screen: one effect creates the core at mount and destroys it at exit, and
   recreates it in place after a failure (`retry`). */

/** What the screen takes from the core */
export type SessionCore = {
  /** null before the first snapshot, and after "حاول مرة ثانية" (Try again) until the new core's snapshot arrives */
  snapshot: SessionSnapshot | null;
  session: RefObject<Session | null>;
  /** The live page stage: `tapAt` is asked for the hand pointer over the tappable parts */
  engine: RefObject<StageEngine | null>;
  ask: CoreAsk | null;
  /** The room contract did not load, so `ask` never arrives: the screen says so and offers a reload, and the first-lesson tour does not wait for Ask */
  askLoadFailed: boolean;
  askState: AskState;
  /** The resume point the core reached if it is ending the lesson now (`time-up`, no seconds left), otherwise null: exiting then writes it itself
      because the `end` event that writes it is lost with the teardown */
  resumeIfEnding: () => CoreProgress["resume"];
  /** Recreates the core in place after a failure (without a second `POST /sessions`) from where it reached, not from the open point */
  retry: () => void;
};

/**
 * The core on the screen. It depends on primitive values, not on the `origins` object: a page re-render (`router.refresh()`) neither destroys a running session nor replays
 * the greeting. The svg is in the page when the effect runs: the frame put it in during the layout effect (`StageFrame`) before it. `time` has a stable identity for the whole lesson; changing it
 * recreates the core just as a change of chapter or language does. The two texts, `signIn`, `onEvent` and `onStopping` are in refs so the core is not rebuilt
 * when the router or language changes, nor because the screen passed a function with a new identity: a core recreated needlessly replays the greeting and starts the lesson from its beginning.
 */
export function useSessionCore({
  loaded,
  playback,
  svg,
  progress,
  language,
  origins,
  courseSlug,
  chapterNo,
  opened,
  time,
  explainThis,
  signIn,
  onEvent,
  onStopping,
}: {
  loaded: LoadedChapter;
  playback: Playback;
  svg: SVGSVGElement;
  progress: CoreSetup["progress"];
  language: ExplanationLanguage;
  origins: { json: string; media: string };
  courseSlug: string;
  chapterNo: number;
  opened: OpenedSession;
  time: { bind: (session: Session) => () => void };
  explainThis: RefObject<{ ar: string; en: string }>;
  signIn: RefObject<() => void>;
  onEvent: (event: SessionEvent) => void;
  onStopping: () => void;
}): SessionCore {
  const session = useRef<Session | null>(null);
  const engine = useRef<StageEngine | null>(null);
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  /* The core is recreated in place after a failure (without a second `POST /sessions`) from where it reached, not from the open point */
  const [attempt, setAttempt] = useState(0);
  const latest = useRef<CoreProgress>({ pace: opened.pace, paces: opened.paces, resume: opened.resume, liveAnswers: opened.liveAnswers });
  const [ask, setAsk] = useState<CoreAsk | null>(null);
  const [askLoadFailed, setAskLoadFailed] = useState(false);
  const askState = useAskState(ask?.flow ?? null);
  const { json: jsonOrigin, media: mediaOrigin } = origins;
  const sessionId = opened.sessionId;
  /* The last thing the screen passed; it is written in an effect that runs before the core's effect so the core finds it at the first event */
  const handlers = useRef({ onEvent, onStopping });
  useEffect(() => {
    handlers.current = { onEvent, onStopping };
  });

  useEffect(
    () =>
      startSessionCore(
        {
          loaded, playback, svg, progress, language, courseSlug, sessionId,
          origins: { json: jsonOrigin, media: mediaOrigin },
          from: latest.current,
          explainThis: { get ar() { return explainThis.current.ar; }, get en() { return explainThis.current.en; } },
        },
        {
          session: (s) => {
            session.current = s;
          },
          engine: (made) => {
            engine.current = made;
          },
          snapshot: setSnapshot,
          event: (event) => {
            if (event.type === "resume-point") latest.current = { ...latest.current, resume: event.resume };
            else if (event.type === "pace") latest.current = { ...latest.current, pace: event.pace };
            handlers.current.onEvent(event);
          },
          bind: (s) => time.bind(s),
          ask: setAsk,
          loadFailed: () => setAskLoadFailed(true),
          signedOut: () => signIn.current(),
          stopping: () => handlers.current.onStopping(),
        },
      ),
    // `chapterNo` follows `courseSlug`: another chapter means another core
    [svg, progress, loaded, playback, language, jsonOrigin, mediaOrigin, courseSlug, chapterNo, time, attempt, sessionId, explainThis, signIn],
  );

  const retry = useCallback(() => {
    setSnapshot(null);
    setAskLoadFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  const resumeIfEnding = useCallback(() => {
    const resume = latest.current.resume;
    return resume && session.current?.snapshot().secondsLeft === 0 ? resume : null;
  }, []);

  return { snapshot, session, engine, ask, askLoadFailed, askState, resumeIfEnding, retry };
}
