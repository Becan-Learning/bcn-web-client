import type { CheckpointView, SessionSnapshot } from "@becan/player";
import { canRestartAtNewPace, isPausable, isSpeaking, offersContinue } from "./screen-snapshot";

/* The session bar's rules: which buttons the situation asks for now, which one is amber, and whether «اسأل» (Ask) and «وقّف» (Pause) show. Derived from the session snapshot and
   a few facts about the screen alone, with no React and no text: the buttons are keys and action names, and `useSituation` (`components/session/session-controls.tsx`) gives them
   their labels and handlers.

   The greeting waits for a start or a resume, the end of a lesson waits for a continue, a comprehension question waits for a tap on the stage or a number in the field, and the end of the Chapter
   returns to the course. The transient buttons («ارجع لمكانك» (Go back to your place), «أعد الموضوع» (Replay the topic), the discussion's «كمّل» (Continue)) come before the permanent ones.

   One amber button at any moment (pattern 8): what the student advances with now («ابدأ» (Start), «كمّل» (Continue), «الدرس التالي» (Next lesson)…); and when the situation asks
   for nothing, «اسأل» (Ask) becomes the amber one. During the spoken question «أرسل سؤالك» (Send your question) in the chat panel is the only amber button, so what is in the bar drops
   to outlined. */

export type Tone = "main" | "secondary";

/** Each situation button by its key; its label comes from the key */
export type SituationKey = "go-on" | "restart" | "back" | "over" | "begin" | "continue" | "choose" | "next" | "course" | "skip";

/** What a situation button does: a session action by its name, or `outline` (opening the outline from the button) */
export type SituationAction = "continue" | "restartTopic" | "back" | "startOver" | "start" | "backToCourse" | "skip" | "outline";

/** A button the situation asks for now */
export type SituationButtonRule = {
  key: SituationKey;
  tone: Tone;
  action: SituationAction;
  /** Appears and disappears with the session state: if it disappears while it holds focus, focus moves to a permanent button */
  transient?: boolean;
};

/** What the screen tells the rules beside the snapshot */
export type SituationInput = {
  /** The bar has «اسأل» (Ask) */
  askAvailable: boolean;
  /** A spoken question is being prepared or listened to */
  recording: boolean;
  /** The screen has an outline to open */
  navigable: boolean;
  /** The chat panel is open */
  chatOpen: boolean;
  /** «كمّل» (Continue) for the discussion is in the open chat panel, not in the bar, so the amber button is not repeated */
  continueInChat: boolean;
};

/** What is shown in the bar now, derived from the snapshot */
export type SituationRules = {
  /** The situation buttons: the transient first, then the permanent, with the amber last */
  buttons: SituationButtonRule[];
  /** A comprehension question is waiting for the answer */
  checkpoint: CheckpointView | null;
  /** «أجب» (Answer) in the number field is amber: no «كمّل» (Continue) above it and no spoken question */
  answerPrimary: boolean;
  /** The session is running: after its end (time or idleness) the core rejects every command */
  live: boolean;
  askable: boolean;
  /** «اسأل» (Ask) is the amber one: no situation action, no spoken question, and the panel is closed */
  askPrimary: boolean;
  /** Audio that can be paused now and no open discussion: the «وقّف/شغّل» (Pause/Play) button, otherwise the Becan face */
  showPause: boolean;
  speaking: boolean;
};

export function situationOf(snapshot: SessionSnapshot, input: SituationInput): SituationRules {
  const { phase, playback } = snapshot;
  const checkpoint = playback?.checkpoint ?? null;
  const awaiting = phase === "checkpoint" && checkpoint?.awaiting === true;
  const chapterFinished = phase === "greeting" && snapshot.resume?.finished === true;
  const live = snapshot.ended === null && phase !== "time-up";
  const navigable = input.navigable && live;
  /* An open discussion (ADR 0009): the explanation is paused and resumes only with «كمّل» (Continue). In the topic, the intro and a comprehension question the bar offers «كمّل» instead of «شغّل» (Play);
     in the greeting and the ends of the lesson and the Chapter, their primary button keeps its meaning (it ends the discussion and then does what it does) */
  const discussing = offersContinue(snapshot);
  const askable = input.askAvailable && live;
  const recording = askable && input.recording;
  const main: Tone = recording ? "secondary" : "main";

  const buttons: SituationButtonRule[] = [];
  let primary = false;
  const goOn = () => {
    primary = true;
    if (!input.continueInChat) buttons.push({ key: "go-on", tone: main, action: "continue", transient: true });
  };
  if (canRestartAtNewPace(snapshot)) {
    buttons.push({ key: "restart", tone: "secondary", action: "restartTopic", transient: true });
  }
  if (snapshot.back) {
    buttons.push({ key: "back", tone: "secondary", action: "back", transient: true });
  }
  const startOver = (tone: Tone): SituationButtonRule => ({ key: "over", tone, action: "startOver" });
  /* The greeting: no resume gives «ابدأ» (Start); a resume gives «كمّل» (Continue) or replaying the lesson; and a finished Chapter gives «اختر درسًا» (Choose a lesson) from the outline or replaying the lesson */
  if (phase === "greeting" && !snapshot.resume) {
    primary = true;
    buttons.push({ key: "begin", tone: main, action: "start" });
  }
  if (phase === "greeting" && snapshot.resume && !snapshot.resume.finished) {
    primary = true;
    buttons.push(startOver("secondary"), { key: "continue", tone: main, action: "continue" });
  }
  if (chapterFinished) {
    primary = true;
    if (navigable) buttons.push(startOver("secondary"), { key: "choose", tone: main, action: "outline" });
    else buttons.push(startOver(main));
  }
  if (phase === "lesson-end") {
    primary = true;
    buttons.push({ key: "next", tone: main, action: "continue" });
  }
  if (phase === "chapter-end") {
    primary = true;
    buttons.push({ key: "course", tone: main, action: "backToCourse" });
  }
  if (discussing && !awaiting) goOn();
  if (awaiting && checkpoint) {
    if (checkpoint.type === "number" && checkpoint.field) primary = true;
    buttons.push({ key: "skip", tone: "secondary", action: "skip" });
    if (discussing) goOn();
  }

  return {
    buttons,
    checkpoint: awaiting ? checkpoint : null,
    answerPrimary: !discussing && !recording,
    live,
    askable,
    askPrimary: askable && !recording && !primary && !input.chatOpen,
    showPause: isPausable(snapshot) && snapshot.discussion === null,
    speaking: isSpeaking(snapshot),
  };
}
