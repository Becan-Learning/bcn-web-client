import type { ReactNode, RefObject } from "react";
import { titleIn, type ChapterLesson, type Lang, type LessonTopic, type SessionSnapshot } from "@becan/player";
import { offersContinue, type Phase, type ProgressFeed } from "@/lib/session/screen-snapshot";
import type { SlidePage } from "@/lib/session/slides";
import type { ControlsProps } from "./session-controls";
import type { OutlineActions } from "./session-outline";
import type { SlidesExplain } from "./slides-pane";
import type { StageHandle } from "./stage-frame";
import type { LessonTopicsState, OutlineSource } from "./use-lesson-topics";
import type { Arrangement } from "./use-session-layout";

/* What the running session's screen shows, derived once (`useSessionScreen` in `use-session-screen.ts`): the state and the actions are all here,
   and `SessionLayout` arranges them and decides nothing of the session's logic. References to page elements are outside the model (`LayoutProps`): the model is read
   while rendering and refs are not read in it. What is derived without React (the student's position, where «كمّل» (Continue) and the chat are, and the board hint) are pure functions here. */

export type LayoutProps = {
  screen: SessionScreen;
  /** The screen's root: the first-session tour's anchors are searched in it */
  view: RefObject<HTMLElement | null>;
  /** The chat panel: it takes focus when opened from «اسأل» (Ask) while the input box is disabled */
  chatPanel: RefObject<HTMLElement | null>;
};

export type SessionScreen = {
  /** The screen's arrangement now (`useArrangement`, and the board with its button) */
  arrangement: Arrangement;
  courseName: string;
  chapterNo: number;
  /** null before the first snapshot */
  snapshot: SessionSnapshot | null;
  /** The Explanation language: the stage, the titles and the spoken text are content in its language */
  lang: Lang;
  phase: Phase;
  /** The student's position («الدرس 1 · الموضوع 2 من 3» (Lesson 1 · Topic 2 of 3)) and the topic title, the screen's `h1` */
  heading: { kicker: string; title: string };
  /** The sentence being spoken now */
  caption: string;
  stage: StageHandle;
  progress: ProgressFeed;
  /** What remains of the session in seconds; null after its end */
  secondsLeft: number | null;
  /** The session ended (time or idleness): exit leaves the screen without confirmation */
  over: boolean;
  /** A bubble pointing to support */
  supportHint: boolean;
  /** Exit from the top bar: the confirmation dialog in a running session */
  requestExit: (opener: HTMLElement) => void;
  /** Leaving the screen for the course after the session ends */
  leave: () => void;
  /** The session's buttons; null before the first snapshot */
  controls: ControlsProps | null;
  /** «اضغط على السبورة لتسأل» (Tap the board to ask) when a tap is understood and nothing else is being said */
  stageHint: boolean;
  /** The «اسأل» (Ask) status (`role="status"`) and the «اضغط لتسمع الإجابة» (Tap to hear the answer) button; null before the tutor's link is ready. It is drawn in one place in every arrangement */
  askStatus: ReactNode;
  chat: ChatModel;
  slides: SlidesModel;
  /** null when there is no navigation: before the first snapshot, over the disconnection, and after the session ends */
  outline: OutlineModel | null;
  /** The full-screen board with its button */
  board: BoardModel;
};

export type ChatModel = {
  shown: boolean;
  /** «باقي لك N إجابات حيّة» (You have N live answers left) in the panel's header */
  leftText: string | null;
  close: () => void;
  /** «كمّل» (Continue) for the discussion is at the bottom of the panel, not in the bar */
  continueHere: boolean;
  /** A spoken question in progress: «أرسل سؤالك» (Send your question) is the only amber button */
  recording: boolean;
  onContinue: () => void;
  /** `wide`: the slides above the panel, which is folded to its header */
  collapsed: boolean;
  expand: () => void;
  transcript: (className: string) => ReactNode;
  /** The input box. null after the session ends */
  composer: ReactNode;
};

type SlidesModel = {
  /** Shown in this arrangement now (open, no comprehension question on `compact`, and no full-screen board) */
  shown: boolean;
  slide: SlidePage | null;
  url: string | null;
  explain: SlidesExplain | undefined;
  /** The file's pages that the current topic explains */
  pages: readonly number[];
  hide: () => void;
  /** `wide`: «كل السلايدات» (All the slides) brings the panel back above the chat */
  showAll: () => void;
  /** `wide`: the chat is open and the slides are a small card under it */
  card: boolean;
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

/** Where the chat and «كمّل» (Continue) are: on `wide` the chat is folded to its header when the student asks for the slides above it; and «كمّل» for the discussion is in the open panel (the amber button is not
    repeated in the bar), except when folded, when it stays in the bar. */
export function chatPlacement({
  arrangement,
  chatShown,
  slidesShown,
  slidesFirst,
  snapshot,
}: {
  arrangement: Arrangement;
  chatShown: boolean;
  slidesShown: boolean;
  slidesFirst: boolean;
  snapshot: SessionSnapshot | null;
}): { collapsed: boolean; continueHere: boolean } {
  const collapsed = arrangement === "wide" && chatShown && slidesShown && slidesFirst;
  return { collapsed, continueHere: !collapsed && chatShown && snapshot !== null && offersContinue(snapshot) && !snapshot.ended };
}

/** «اضغط على السبورة لتسأل» (Tap the board to ask) when a tap is understood and nothing else is being said: «اسأل» (Ask) is ready and not locked, the panel is closed, and the explanation is in a topic or an intro */
export function offersStageHint({ askReady, askBlocked, chatShown, snapshot }: {
  askReady: boolean;
  askBlocked: boolean;
  chatShown: boolean;
  snapshot: SessionSnapshot | null;
}): boolean {
  return askReady && !askBlocked && !chatShown && snapshot !== null && (snapshot.phase === "topic" || snapshot.phase === "intro");
}
