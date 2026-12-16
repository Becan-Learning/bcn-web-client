"use client";

import { Fragment, useMemo, useState, type ReactNode, type RefObject } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { Lang } from "@becan/player";
import { isNavigable, isOver, phaseOf, tourReady, type ProgressFeed } from "@/lib/session/screen-snapshot";
import { explainTarget } from "@/lib/session/slides";
import { AskComposer, AskStatus, useAskAlert } from "./ask-composer";
import { AskTranscript } from "./ask-chat";
import type { LoadedChapter } from "@/lib/session/play-session";
import type { SessionActions, SessionTools } from "./session-controls";
import { answersInPanel, continuesInChat, positionParts, screenPlace, topicPagesIn, type BoardModel, type PositionPart, type SessionScreen } from "./session-screen";
import type { SlidesExplain } from "./slides-pane";
import { useLessonTopics, type OutlineSource } from "./use-lesson-topics";
import { liveAnswerNotice } from "@/lib/session/live-answer-notice";
import type { OpenedSession } from "@/lib/session/open-session";
import { LiveAnswerNotice } from "./live-answer-notice";
import type { SessionCore } from "./use-session-core";
import { useChatPanel, useOutlineState, useSlidesState, useStageHandlers } from "./use-session-panels";
import { isPhone, type Arrangement, type LayoutClass } from "./use-session-layout";

/**
 * The screen model (`SessionScreen`) from the core and the panels' state: everything the running lesson's logic decides, so `SessionLayout` only arranges it and decides nothing.
 * The panels' state (chat, slides, index) and the stage handlers come from `use-session-panels.ts`, and what is derived without React from `session-screen.ts`
 * and `screen-snapshot.ts`. It is called once in `Playing`; and `tourReady` comes with it for the first-lesson tour.
 */
export function useSessionScreen({
  course,
  loaded,
  opened,
  liveAnswersResetsAt,
  lang,
  supportHint,
  layout,
  arrangement,
  board,
  svg,
  progress,
  chatPanel,
  core,
  actions,
  confirmEnd,
  leave,
}: {
  course: { name: string; slug: string; chapterNo: number; chapterTitle: string; jsonOrigin: string };
  loaded: LoadedChapter;
  /** The Session's opening: whether the count is shown and the warning threshold (`opened.liveAnswers`) */
  opened: Pick<OpenedSession, "liveAnswers">;
  /** When a Free count starts again, from the Allowance the page read; null when it could not be read or the Plan has no reset */
  liveAnswersResetsAt: string | null;
  /** The explanation language */
  lang: Lang;
  supportHint: boolean;
  /** The layout class of the viewport, with the full-screen board or without it */
  layout: LayoutClass;
  arrangement: Arrangement;
  board: BoardModel;
  svg: SVGSVGElement;
  progress: ProgressFeed;
  chatPanel: RefObject<HTMLElement | null>;
  core: SessionCore;
  actions: SessionActions;
  /** The "أنهِ الحصة؟" (End the lesson?) dialog from the top bar button; focus returns to `opener` when it closes */
  confirmEnd: (opener: HTMLElement) => void;
  /** Leave the screen to the course */
  leave: () => void;
}): { screen: SessionScreen; tourReady: boolean } {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const { snapshot, ask, askState, session, engine } = core;
  /* The warning is shown once per Session: after the student dismisses it, it does not come back (a new Session starts with it unseen) */
  const [warningDismissed, setWarningDismissed] = useState(false);
  const notice = liveAnswerNotice({
    countShown: opened.liveAnswers.countShown,
    warnAt: opened.liveAnswers.warnAt,
    left: snapshot?.liveAnswersLeft ?? null,
    capped: askState.blocked === "live_answers_used_up",
    warningDismissed,
  });
  const wide = arrangement === "wide";

  /* The chapter index: its lessons from `chapter.json`, and the topics of lessons other than the current one from `lesson.json` through the same loader the core reads with */
  const outlineSource = useMemo<OutlineSource>(() => ({
    chapter: loaded.chapter,
    loadLesson: (lesson) => loaded.player.loadLesson(loaded.player.releaseLoader(loaded.loader, lesson.slug, lesson.release)),
  }), [loaded]);

  const phase = phaseOf(snapshot);
  const awaiting = snapshot?.playback?.checkpoint?.awaiting === true;
  const navigable = isNavigable(snapshot);
  const over = isOver(snapshot);

  const chat = useChatPanel(ask?.flow ?? null, askState, snapshot, chatPanel, useAskAlert(ask));

  /* There is no room for the slides beside the full-screen board, and on an upright phone the answer panel takes their place */
  const slidesHidden = answersInPanel(arrangement, awaiting);
  const slidesCovered = slidesHidden || arrangement === "board" || chat.shown;
  const slides = useSlidesState(snapshot, { jsonOrigin: course.jsonOrigin, courseSlug: course.slug, chapterNo: course.chapterNo }, slidesCovered);

  const outline = useOutlineState(arrangement, snapshot, navigable, actions, session);

  const tools: SessionTools = {
    chat: chat.shown,
    onChat: chat.toggle,
    onOutline: navigable ? outline.toggle : undefined,
  };

  /* Ending the lesson from the top bar: the confirmation dialog. After the lesson has ended (time or idleness) there is nothing to confirm, so the screen is left directly */
  const requestExit = (opener: HTMLElement) => {
    if (over) leave();
    else confirmEnd(opener);
  };

  const stage = useStageHandlers(svg, engine, session, !(askState.blocked && !awaiting));

  /* The chapter lessons' topics once for the index and the slides («اشرح السلايد» (Explain the slide) searches them for the first topic that explains the slide): fetched when the index opens
     or there is a slide to show, and on `wide` with the lesson (the index column's slices) */
  const slide = slides.slide;
  const topics = useLessonTopics(outlineSource, outline.open || slide !== null || (wide && navigable), snapshot?.manifest ?? null);
  const playingLesson = snapshot?.lesson ?? null;
  const playingTopic = snapshot?.topic ?? null;
  const jump = outline.actions.jump;
  /* «اشرح السلايد» (Explain the slide) is a jump like the index jump: without «ارجع لمكانك» (Go back to your place), and the bar says the core's rejection as it does there */
  const slidesExplain = useMemo<SlidesExplain | undefined>(
    () =>
      slide
        ? {
            targetFor: (page) =>
              explainTarget({
                lessons: outlineSource.chapter.lessons,
                topicsOf: topics.topicsOf,
                slide: { file: slide.file, page },
                playing: playingLesson === null ? null : { lesson: playingLesson, topic: playingTopic },
                lang,
              }),
            onExplain: ({ lesson, topic }) => jump({ lesson, topic }),
          }
        : undefined,
    [slide, outlineSource, topics.topicsOf, playingLesson, playingTopic, lang, jump],
  );

  /* The student's position and the topic title (the screen's only `h1`) from the snapshot; and the topic's pages from the displayed file for the feed's marks */
  const place = screenPlace(snapshot, loaded.chapter.lessons, lang);
  const partText: Record<PositionPart, () => ReactNode> = {
    course: () => <bdi>{course.name}</bdi>,
    chapter: () => t(wide || arrangement === "tablet" ? "chapterShort" : "chapter", { number: number(course.chapterNo) }),
    lesson: () => (place.lesson === null ? null : t("lessonN", { number: number(place.lesson) })),
    topic: () => (place.topic ? t("topicPosition", { number: number(place.topic.number), total: number(place.topic.total) }) : null),
  };
  const kicker = positionParts(arrangement, place).map((part, i) => (
    <Fragment key={part}>
      {i > 0 ? " · " : null}
      {partText[part]()}
    </Fragment>
  ));
  const { topicEntry } = place;
  const topicPages = useMemo(() => topicPagesIn(topicEntry, slide?.file ?? null), [slide, topicEntry]);
  const continueInChat = continuesInChat(snapshot, chat.shown);

  const screen: SessionScreen = {
    arrangement,
    captioned: !isPhone(layout),
    courseName: course.name,
    chapterNo: course.chapterNo,
    snapshot,
    lang,
    phase,
    heading: { kicker, title: place.title ?? course.chapterTitle },
    caption: snapshot?.playback?.sentence?.text ?? "",
    stage,
    progress,
    over,
    supportHint,
    requestExit,
    leave,
    controls: snapshot
      ? {
          snapshot,
          lang,
          actions,
          tools,
          phase,
          continueInChat,
          jumpFailed: outline.jumpFailed,
          ask: ask ? { blocked: askState.blocked !== null, recording: chat.voiceBusy } : undefined,
        }
      : null,
    chat: {
      shown: chat.shown,
      status: ask ? <AskStatus flow={ask.flow} link={ask.link} /> : null,
      notice: <LiveAnswerNotice notice={notice} courseId={course.slug} resetsAt={liveAnswersResetsAt} onDismiss={() => setWarningDismissed(true)} />,
      close: chat.close,
      continueHere: continueInChat,
      recording: chat.voiceBusy,
      onContinue: () => {
        chat.continued();
        actions.continue();
      },
      transcript: (className) => <AskTranscript turns={askState.turns} lang={lang} onRetry={(turn) => ask?.flow.retry(turn)} className={className} />,
      composer:
        ask && snapshot && !snapshot.ended ? (
          <AskComposer flow={ask.flow} snapshot={snapshot} text={chat.draft} onText={chat.setDraft} />
        ) : null,
    },
    slides: {
      hidden: slidesHidden,
      covered: slidesCovered,
      slide,
      url: slides.url,
      explain: slidesExplain,
      pages: topicPages,
      view: slides.view,
    },
    outline:
      snapshot && navigable
        ? {
            open: outline.open,
            setOpen: outline.setOpen,
            openFrom: outline.openFrom,
            opener: outline.opener,
            source: outlineSource,
            actions: outline.actions,
            topics,
            live: phase === "live",
            nowLabel: phase === "live" || phase === "paused" || phase === "question" ? t(`phase.${phase}`) : t("Slides.now"),
          }
        : null,
    board,
  };

  /* The tour does not wait for an Ask that cannot arrive (the room contract failed to load): it points at the disabled button like any other time the lesson cannot be asked about */
  return { screen, tourReady: tourReady(snapshot, ask !== null || core.askLoadFailed) };
}
