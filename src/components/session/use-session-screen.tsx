"use client";

import { useMemo, type RefObject } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { Lang } from "@becan/player";
import { isNavigable, isOver, phaseOf, tourReady, type ProgressFeed } from "@/lib/session/screen-snapshot";
import { explainTarget } from "@/lib/session/slides";
import { AskComposer, AskStatus, AskTranscript, useLiveAnswersLeft } from "./ask-chat";
import type { LoadedChapter } from "./play-session";
import type { SessionActions, SessionTools } from "./session-controls";
import { chatPlacement, offersStageHint, screenPlace, topicPagesIn, type BoardModel, type SessionScreen } from "./session-screen";
import type { SlidesExplain } from "./slides-pane";
import { useLessonTopics, type OutlineSource } from "./use-lesson-topics";
import type { SessionCore } from "./use-session-core";
import { useChatPanel, useOutlineState, useSlidesState, useStageHandlers } from "./use-session-panels";
import type { Arrangement } from "./use-session-layout";

/**
 * نموذج الشاشة (`SessionScreen`) من النواة وحال الألواح: كل ما يقرّره منطق الحصة الجارية، فيرتّبه `SessionLayout` ولا يقرّر شيئًا.
 * حال الألواح (المحادثة، السلايدات، الفهرس) ومعالجات المسرح من `use-session-panels.ts`، وما يُشتقّ بلا React من `session-screen.ts`
 * و`screen-snapshot.ts`. يُستدعى مرة واحدة في `Playing`؛ و`tourReady` معه لجولة أول حصة.
 */
export function useSessionScreen({
  course,
  loaded,
  secondsAtOpen,
  lang,
  supportHint,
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
  /** الباقي من الحصة كما فُتحت، قبل أول نبضة */
  secondsAtOpen: number;
  /** لغة الشرح */
  lang: Lang;
  supportHint: boolean;
  arrangement: Arrangement;
  board: BoardModel;
  svg: SVGSVGElement;
  progress: ProgressFeed;
  chatPanel: RefObject<HTMLElement | null>;
  core: SessionCore;
  actions: SessionActions;
  /** نافذة «أنهِ الحصة؟» من زرّ الشريط العلوي؛ يعود التركيز إلى `opener` حين تُغلق */
  confirmEnd: (opener: HTMLElement) => void;
  /** ترك الشاشة إلى المقرر */
  leave: () => void;
}): { screen: SessionScreen; tourReady: boolean } {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const { snapshot, ask, askState, session, engine } = core;
  const liveAnswersLeft = useLiveAnswersLeft(snapshot, askState.blocked !== null);
  const wide = arrangement === "wide";

  /* فهرس الفصل: دروسه من `chapter.json`، ومواضيع غير الجاري من `lesson.json` بالمحمِّل نفسه الذي تقرأ به النواة */
  const outlineSource = useMemo<OutlineSource>(() => ({
    chapter: loaded.chapter,
    loadLesson: (lesson) => loaded.player.loadLesson(loaded.player.releaseLoader(loaded.loader, lesson.slug, lesson.release)),
  }), [loaded]);

  const phase = phaseOf(snapshot);
  const awaiting = snapshot?.playback?.checkpoint?.awaiting === true;
  const navigable = isNavigable(snapshot);
  const over = isOver(snapshot);

  const chat = useChatPanel(ask?.flow ?? null, askState, snapshot, chatPanel);

  /* لا مكان للسلايدات بجانب السبورة بملء الشاشة، وعلى `compact` يأخذ لوح الإجابة مكانها */
  const slides = useSlidesState(
    snapshot,
    { jsonOrigin: course.jsonOrigin, courseSlug: course.slug, chapterNo: course.chapterNo },
    arrangement === "board" || (arrangement === "compact" && awaiting),
  );

  const outline = useOutlineState(arrangement, snapshot, navigable, actions, session);

  const tools: SessionTools = {
    chat: chat.shown,
    onChat: chat.toggle,
    slides: slides.open,
    onSlides: slides.toggle,
    onOutline: navigable ? outline.toggle : undefined,
  };

  /* إنهاء الحصة من الشريط العلوي: نافذة التأكيد. بعد أن انتهت الحصة (وقت أو خمول) لا شيء يُؤكَّد فيُترك الشاشة مباشرة */
  const requestExit = (opener: HTMLElement) => {
    if (over) leave();
    else confirmEnd(opener);
  };

  const stage = useStageHandlers(svg, engine, session, !(askState.blocked && !awaiting));

  /* مواضيع دروس الفصل مرة واحدة للفهرس وللسلايدات («اشرح السلايد» يبحث فيها عن أول موضوع يشرح السلايد): تُجلب حين يُفتح الفهرس
     أو يُعرض سلايد، وعلى `wide` مع الحصة (شرائح عمود الفهرس) */
  const slide = slides.slide;
  const topics = useLessonTopics(outlineSource, outline.open || (slides.shown && slide !== null) || (wide && navigable), snapshot?.manifest ?? null);
  const playingLesson = snapshot?.lesson ?? null;
  const playingTopic = snapshot?.topic ?? null;
  const jump = outline.actions.jump;
  /* «اشرح السلايد» قفزة كقفزة الفهرس: بلا «ارجع لمكانك»، ورفض النواة تقوله الشريط كما هناك */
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

  /* موضع الطالب وعنوان الموضوع (`h1` الشاشة الوحيد) من اللقطة؛ وصفحات الموضوع من الملف المعروض لشريط المصغّرات */
  const place = screenPlace(snapshot, loaded.chapter.lessons, lang);
  const kicker =
    place.lesson === null
      ? t("chapter", { number: number(course.chapterNo) })
      : place.topic
        ? t("lessonTopicOf", { lesson: number(place.lesson), number: number(place.topic.number), total: number(place.topic.total) })
        : t("lessonN", { number: number(place.lesson) });
  const { topicEntry } = place;
  const topicPages = useMemo(() => topicPagesIn(topicEntry, slide?.file ?? null), [slide, topicEntry]);
  const { collapsed: chatCollapsed, continueHere: continueInChat } = chatPlacement({
    arrangement,
    chatShown: chat.shown,
    slidesShown: slides.shown,
    slidesFirst: chat.slidesFirst,
    snapshot,
  });
  const askStatus = ask ? <AskStatus flow={ask.flow} link={ask.link} /> : null;

  const screen: SessionScreen = {
    arrangement,
    courseName: course.name,
    chapterNo: course.chapterNo,
    snapshot,
    lang,
    phase,
    heading: { kicker, title: place.title ?? course.chapterTitle },
    caption: snapshot?.playback?.sentence?.text ?? "",
    stage,
    progress,
    secondsLeft: over ? null : (snapshot?.secondsLeft ?? secondsAtOpen),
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
          ask: ask ? { blocked: askState.blocked !== null, recording: chat.voiceBusy, status: askStatus } : undefined,
        }
      : null,
    stageHint: offersStageHint({ askReady: ask !== null, askBlocked: askState.blocked !== null, chatShown: chat.shown, snapshot }),
    askStatus,
    chat: {
      shown: chat.shown,
      leftText: liveAnswersLeft,
      close: chat.close,
      continueHere: continueInChat,
      recording: chat.voiceBusy,
      onContinue: () => {
        chat.continued();
        actions.continue();
      },
      collapsed: chatCollapsed,
      expand: chat.expand,
      transcript: (className) => <AskTranscript turns={askState.turns} lang={lang} onRetry={(turn) => ask?.flow.retry(turn)} className={className} />,
      composer:
        ask && snapshot && !snapshot.ended ? (
          <AskComposer flow={ask.flow} snapshot={snapshot} text={chat.draft} onText={chat.setDraft} />
        ) : null,
    },
    slides: {
      shown: slides.shown,
      slide,
      url: slides.url,
      explain: slidesExplain,
      pages: topicPages,
      hide: slides.hide,
      showAll: chat.showSlides,
      card: chat.shown && !chat.slidesFirst,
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

  return { screen, tourReady: tourReady(snapshot, ask !== null) };
}
