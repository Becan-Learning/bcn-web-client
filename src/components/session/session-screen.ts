import type { ReactNode, RefObject } from "react";
import { titleIn, type ChapterLesson, type Lang, type LessonTopic, type SessionSnapshot } from "@becan/player";
import { offersContinue, type Phase, type ProgressFeed } from "@/lib/session/screen-snapshot";
import type { SlidePage } from "@/lib/session/slides";
import type { ControlsProps } from "./session-controls";
import type { OutlineActions } from "./session-outline";
import type { SlidesExplain, SlidesView } from "./slides-pane";
import type { StageHandle } from "./stage-frame";
import type { LessonTopicsState, OutlineSource } from "./use-lesson-topics";
import type { Arrangement } from "./use-session-layout";

/* What the running session's screen shows, derived once (`useSessionScreen` in `use-session-screen.ts`): the state and the actions are all here,
   and `SessionLayout` arranges them and decides nothing of the session's logic. References to page elements are outside the model (`LayoutProps`): the model is read
   while rendering and refs are not read in it. What is derived without React (the student's position, and where «كمّل» (Continue) is) are pure functions here. */

export type LayoutProps = {
  screen: SessionScreen;
  /** The screen's root: the first-session tour's anchors are searched in it */
  view: RefObject<HTMLElement | null>;
  /** The chat panel: it takes focus when opened from «اسأل» (Ask) while the input box is disabled */
  chatPanel: RefObject<HTMLElement | null>;
};

export type SessionScreen = {
  /** The screen's arrangement now (`useLayoutClass`, and the full-screen board with its button) */
  arrangement: Arrangement;
  /** The spoken text under the Stage: not on a phone, on the full-screen board either */
  captioned: boolean;
  courseName: string;
  chapterNo: number;
  /** null before the first snapshot */
  snapshot: SessionSnapshot | null;
  /** The Explanation language: the stage, the titles and the spoken text are content in its language */
  lang: Lang;
  phase: Phase;
  /** The student's position, as much of it as the layout has room for («الدرس 1 · الموضوع 2 من 3» (Lesson 1 · Topic 2 of 3)), and the topic title, the screen's `h1` */
  heading: { kicker: ReactNode; title: string };
  /** The sentence being spoken now */
  caption: string;
  stage: StageHandle;
  progress: ProgressFeed;
  /** The session ended (idleness, or another device or the server closed it): exit leaves the screen without confirmation */
  over: boolean;
  /** A bubble pointing to support */
  supportHint: boolean;
  /** Exit from the top bar: the confirmation dialog in a running session */
  requestExit: (opener: HTMLElement) => void;
  /** Leaving the screen for the course after the session ends */
  leave: () => void;
  /** The session's buttons; null before the first snapshot */
  controls: ControlsProps | null;
  chat: ChatModel;
  slides: SlidesModel;
  /** null when there is no navigation: before the first snapshot, over the disconnection, and after the session ends */
  outline: OutlineModel | null;
  /** The full-screen board with its button */
  board: BoardModel;
};

export type ChatModel = {
  shown: boolean;
  /** The «اسأل» (Ask) status and the «اضغط لتسمع الإجابة» (Tap to hear the answer) button; null before the tutor's link is ready. It is said here in every arrangement, and the permanent region
      outside the panel (`AskStatusAnnouncer`) says it to a screen reader */
  status: ReactNode;
  /** The Live answer line under the input box: the Free count, the paid warning or the reason at the cap (`LiveAnswerNotice`) */
  notice: ReactNode;
  close: () => void;
  /** «كمّل» (Continue) for the discussion is at the bottom of the panel, not in the bar */
  continueHere: boolean;
  /** A spoken question in progress: «أرسل سؤالك» (Send your question) is the only amber button */
  recording: boolean;
  onContinue: () => void;
  transcript: (className: string) => ReactNode;
  /** The input box. null after the session ends */
  composer: ReactNode;
};

type SlidesModel = {
  /** There is no place for them now: an upright phone whose Checkpoint took it. They stay in the tree and are not drawn */
  hidden: boolean;
  /** The chat is over them, or they are hidden: nothing of them is drawn */
  covered: boolean;
  slide: SlidePage | null;
  url: string | null;
  explain: SlidesExplain | undefined;
  /** The file's pages that the current topic explains */
  pages: readonly number[];
  view: SlidesView;
};

export type OutlineModel = {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Opens it and keeps whoever opened it (`opener`): focus returns to it when it closes */
  openFrom: (opener: HTMLElement) => void;
  /** Whoever opened the outline, if it is still there */
  opener: () => HTMLElement | null;
  source: OutlineSource;
  actions: OutlineActions;
  topics: LessonTopicsState;
  /** The explanation is being heard now */
  live: boolean;
  /** What is said under the current topic */
  nowLabel: string;
};

export type BoardModel = {
  /** The student entered it with its button: «اخرج من ملء الشاشة» (Exit full screen) appears */
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
};

/* ————— What is derived without React ————— */

/** The student's position in the Chapter from the snapshot: the lesson number (null before it is known), the topic number among the lesson's topics, and its title (content in the Explanation language;
    the lesson's title with no topic, and null before the lesson is known), and the topic itself (its slides for the thumbnails strip). */
export type ScreenPlace = {
  lesson: number | null;
  topic: { number: number; total: number } | null;
  title: string | null;
  topicEntry: LessonTopic | null;
};

export function screenPlace(snapshot: SessionSnapshot | null, lessons: readonly ChapterLesson[], lang: Lang): ScreenPlace {
  const topics = snapshot?.manifest?.topics ?? [];
  const topicIndex = snapshot?.topic ? topics.findIndex((x) => x.slug === snapshot.topic) : -1;
  const topicEntry = topicIndex >= 0 ? topics[topicIndex] : null;
  const lessonIndex = snapshot ? lessons.findIndex((x) => x.slug === snapshot.lesson) : -1;
  return {
    lesson: lessonIndex < 0 ? null : lessonIndex + 1,
    topic: topicEntry ? { number: topicIndex + 1, total: topics.length } : null,
    title: topicEntry ? titleIn(topicEntry.title, lang, topicEntry.slug) : snapshot?.manifest ? titleIn(snapshot.manifest.title, lang, snapshot.manifest.lesson) : null,
    topicEntry,
  };
}

/** The displayed file's pages that the current topic explains, for the thumbnails strip */
export function topicPagesIn(topic: LessonTopic | null, file: string | null): number[] {
  if (!topic || file === null) return [];
  return (topic.slides ?? []).filter((range) => range.file === file).flatMap((range) => range.pages);
}

/** «كمّل» (Continue) for the discussion is in the open chat panel, so the amber button is not repeated in the bar; with the panel closed it is in the bar */
export function continuesInChat(snapshot: SessionSnapshot | null, chatShown: boolean): boolean {
  return chatShown && snapshot !== null && offersContinue(snapshot) && !snapshot.ended;
}

/** Which parts of the student's position the line above the topic title has room for, in order: the course and the Chapter where there is no other place that says them. With no topic (the intro,
    the end of a lesson) it is the lesson, and before the lesson is known the Chapter. */
export type PositionPart = "course" | "chapter" | "lesson" | "topic";
export function positionParts(arrangement: Arrangement, place: Pick<ScreenPlace, "lesson" | "topic">): PositionPart[] {
  const { lesson, topic } = place;
  switch (arrangement) {
    /* The course is beside the line, in its own weight */
    case "wide":
      return ["chapter", ...(lesson === null ? [] : (["lesson"] as const)), ...(topic ? (["topic"] as const) : [])];
    case "tablet":
      return ["course", "chapter", ...(topic ? (["topic"] as const) : lesson === null ? [] : (["lesson"] as const))];
    case "phone-landscape":
      return topic ? ["topic"] : lesson === null ? ["chapter"] : ["lesson"];
    default:
      return lesson === null ? ["chapter"] : topic ? ["lesson", "topic"] : ["lesson"];
  }
}

/** On an upright phone the answer panel of a waiting Checkpoint takes the place of the slides and the bar; elsewhere the answer is a tap on the Stage */
export function answersInPanel(arrangement: Arrangement, awaiting: boolean): boolean {
  return awaiting && (arrangement === "phone" || arrangement === "short-phone");
}
