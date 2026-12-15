import { titleIn, type Lang, type Session, type SessionEvent, type SessionSnapshot } from "@becan/player";
import type { Stage as StageEngine } from "@becan/stage";
import { createAckPlayer } from "./ack-clip";
import { createAskFlow, type AskFlow } from "./ask-flow";
import { sessionLang, type ExplanationLanguage } from "./explanation-language";
import type { OpenedSession } from "./open-session";
import { startPlayback, type LoadedChapter, type Playback } from "./play-session";
import { loadRoomContract } from "./room-contract";
import { clipProgress, sameScreen, type ProgressFeed } from "./screen-snapshot";
import { callTutor } from "./tutor-dispatch";
import { createTutorLink, type TutorLink } from "./tutor-link";
import { acquireLivekitMic, connectLivekitRoom, createAgentAudio } from "./tutor-room";

/* The core of the running lesson and what is created and destroyed with it: the session on the stage (`startPlayback`), the subscription to its snapshots, the greeting, and "اسأل" (Ask) (the
   tutor link, the acknowledgement, and the question frame after the room contract loads). `startSessionCore` does all of that in its order and returns what destroys it in the reverse
   order, without React so it is tested alone. `useSessionCore` (`components/session/use-session-core.ts`) binds it to the screen. */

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
  /** The room contract schema did not load, so «اسأل» (Ask) cannot be offered for the rest of the lesson: only a page reload recovers (`LateLoadFailed`) */
  loadFailed: () => void;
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
    (error) => {
      console.error("Failed to load the room contract:", error);
      if (!cancelled) on.loadFailed();
    },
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
