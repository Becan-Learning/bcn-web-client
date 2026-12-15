"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { titleIn, type Lang, type Session, SessionEvent, SessionSnapshot } from "@becan/player";
import type { Stage as StageEngine } from "@becan/stage";
import { createAckPlayer } from "@/lib/session/ack-clip";
import { createAskFlow, type AskFlow, type AskState } from "@/lib/session/ask-flow";
import type { OpenedSession } from "@/lib/session/open-session";
import { loadRoomContract } from "@/lib/session/room-contract";
import { clipProgress, sameScreen, type ProgressFeed } from "@/lib/session/screen-snapshot";
import { callTutor } from "@/lib/session/tutor-dispatch";
import { createTutorLink, type TutorLink } from "@/lib/session/tutor-link";
import { acquireLivekitMic, connectLivekitRoom, createAgentAudio } from "@/lib/session/tutor-room";
import { useAskState } from "./ask-chat";
import { sessionLang, type ExplanationLanguage } from "./explanation-language";
import { startPlayback, type LoadedChapter, type Playback } from "./play-session";

/* The core of the running lesson and what is created and destroyed with it: the session on the stage (`startPlayback`), the subscription to its snapshots, the greeting, and "اسأل" (Ask) (the
   tutor link, the acknowledgement, and the question frame after the room contract loads). `startSessionCore` does all of that in its order and returns what destroys it in the reverse
   order, without React so it is tested alone; and `useSessionCore` binds it to the screen: one effect creates the core at mount and destroys it at exit, and recreates
   it in place after a failure (`retry`). */

/** What stays from one lesson to its next core after a failure: the pace and the resume point as the core issued them, and the cap and the lesson's paces as it was opened with
    (the paces do not change while the lesson is open) */
export type CoreProgress = Pick<OpenedSession, "pace" | "paces" | "resume" | "liveAnswers">;

/** "اسأل" (Ask): the tutor link and the frame that ties it to the core; they are created with the core and destroyed with it */
export type CoreAsk = { flow: AskFlow; link: TutorLink };

export type CoreSetup = {
  loaded: LoadedChapter;
  playback: Playback;
  svg: SVGSVGElement;
  /** The clip's position for the progress line: written with every snapshot outside React */
  progress: ProgressFeed & { set: (value: number | null) => void };
  language: ExplanationLanguage;
  origins: { json: string; media: string };
  courseSlug: string;
  sessionId: string;
  /** Where the core starts from: what the previous one reached, or what the lesson was opened with */
  from: CoreProgress;
  /** Read when a question is sent with no words: the two texts are in the lesson's language and follow the messages */
  explainThis: { readonly ar: string; readonly en: string };
};

/** What the screen hears from the core, in the order it happens */
export type CoreListeners = {
  /** The live session when it is created, and null when it is destroyed */
  session: (session: Session | null) => void;
  /** The live stage when it is drawn, and null when the core is destroyed */
  engine: (stage: StageEngine | null) => void;
  /** A snapshot that differs in what is seen from the last one delivered (`sameScreen`) */
  snapshot: (snapshot: SessionSnapshot) => void;
  event: (event: SessionEvent) => void;
  /** The link of the lesson's time to the core (`SessionTime.bind`) */
  bind: (session: Session) => () => void;
  ask: (ask: CoreAsk | null) => void;
  /** The tutor left the lesson (the entry ended) */
  signedOut: () => void;
  /** The core is destroyed: what is waiting on it for an answer is folded away (the "أنهِ الحصة؟" (End the lesson?) dialog) */
  stopping: () => void;
};

/**
 * Creates the core in order: the session on the stage → the lesson time → the snapshot subscription → the greeting → the tutor link → the acknowledgement → (after the room contract)
 * the question frame. And it returns what destroys them: the stage → what waits on it → the frame → the link → "اسأل" (Ask) → the subscription → the lesson time → the session. The audio element,
 * its clock, the svg and the progress line are not part of it: they stay for the whole lesson, so clocks do not pile up and the stage is not redrawn from scratch after a failure.
 */
export function startSessionCore(setup: CoreSetup, on: CoreListeners): () => void {
  const { loaded, svg, progress, language, sessionId } = setup;
  const lang: Lang = sessionLang(language);
  const s = startPlayback(loaded, {
    svg,
    clock: setup.playback.clock,
    language,
    opened: setup.from,
    origins: setup.origins,
    courseId: setup.courseSlug,
    onStage: (made) => on.engine(made),
    onEvent: (event) => on.event(event),
  });
  on.session(s);
  const unbind = on.bind(s);
  /* A generic clip that was not loaded (a pace confirmation or a missing "لا أقدر" (I can't) in the lesson's voices): not a session failure. The command went through and the explanation returned to its place;
     no disconnection bar and no retry, and the line in the chat says what happened. It is logged for the developer only */
  let warnedClip: unknown = null;
  /* The core emits a snapshot with every frame while audio is heard: the progress line follows all of them, and the screen is re-rendered only when what is seen changes */
  let shown: SessionSnapshot | null = null;
  const off = s.subscribe((snap) => {
    progress.set(clipProgress(snap));
    if (!shown || !sameScreen(shown, snap)) {
      shown = snap;
      on.snapshot(snap);
    }
    const failed = snap.playback?.clipError ?? null;
    if (failed && failed !== warnedClip) console.warn(`The voice has no usable "${failed.clip}" clip:`, failed.message);
    warnedClip = failed;
  });
  s.greet().catch((error) => console.error("Failed to start the greeting:", error));

  /* The tutor is called by intent, not by opening: the link stays idle until the student focuses the typing box or sends */
  const link = createTutorLink({
    dispatch: async () => {
      const outcome = await callTutor(sessionId);
      if (outcome.kind === "signed-out") on.signedOut();
      return outcome;
    },
    connect: connectLivekitRoom,
    prepareAudio: createAgentAudio,
    acquireMic: acquireLivekitMic,
  });
  const ack = createAckPlayer({
    urlFor: (n) => {
      const voice = s.snapshot().manifest?.voice_key;
      return voice ? loaded.loader.audioUrl("storage", `voices/${voice}/${lang}/ack-${n}.mp3`) : null;
    },
  });
  let flow: AskFlow | null = null;
  let cancelled = false;
  loadRoomContract().then(
    (contract) => {
      if (cancelled) return;
      flow = createAskFlow({
        session: s, link, contract, ack, lang, explainThis: setup.explainThis,
        /* The jump target's title for the chat line: the lesson from `chapter.json`, and the topic from the current lesson's list if it is the target */
        placeOf: (lesson, topic) => {
          const snap = s.snapshot();
          if (topic && snap.lesson === lesson) {
            const found = snap.manifest?.topics.find((x) => x.slug === topic);
            if (found) return titleIn(found.title, lang, found.slug);
          }
          const found = loaded.chapter.lessons.find((l) => l.slug === lesson);
          return found ? titleIn(found.title, lang, found.slug) : null;
        },
      });
      on.ask({ flow, link });
    },
    (error) => console.error("Failed to load the room contract:", error),
  );
  return () => {
    cancelled = true;
    on.engine(null);
    on.stopping();
    flow?.dispose();
    link.close();
    on.ask(null);
    off();
    unbind();
    s.dispose();
    on.session(null);
  };
}

/** What the screen takes from the core */
export type SessionCore = {
  /** null before the first snapshot, and after "حاول مرة ثانية" (Try again) until the new core's snapshot arrives */
  snapshot: SessionSnapshot | null;
  session: RefObject<Session | null>;
  /** The live page stage: `tapAt` is asked for the hand pointer over the tappable parts */
  engine: RefObject<StageEngine | null>;
  ask: CoreAsk | null;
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
          signedOut: () => signIn.current(),
          stopping: () => handlers.current.onStopping(),
        },
      ),
    // `chapterNo` follows `courseSlug`: another chapter means another core
    [svg, progress, loaded, playback, language, jsonOrigin, mediaOrigin, courseSlug, chapterNo, time, attempt, sessionId, explainThis, signIn],
  );

  const retry = useCallback(() => {
    setSnapshot(null);
    setAttempt((n) => n + 1);
  }, []);
  const resumeIfEnding = useCallback(() => {
    const resume = latest.current.resume;
    return resume && session.current?.snapshot().secondsLeft === 0 ? resume : null;
  }, []);

  return { snapshot, session, engine, ask, askState, resumeIfEnding, retry };
}
