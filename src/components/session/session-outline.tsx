"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { motion } from "motion/react";
import { titleIn, type Lang, type Pace, type SessionSnapshot } from "@becan/player";
import { Chevron, CloseIcon, GlobeIcon, ListIcon, WhatsappIcon } from "@/components/becan/icons";
import { whatsappHref } from "@/lib/data/support";
import { placeKey } from "@/lib/session/screen-snapshot";
import { directionOf } from "@/i18n/direction";
import { PulseDot } from "./pulse-dot";
import type { OutlineModel } from "./session-screen";
import { SheetGrab, useSheetDrag } from "./sheet-grab";
import type { OutlineSource } from "./use-lesson-topics";
import type { Arrangement } from "./use-session-layout";

/* The Chapter outline: its lessons and topics, and a jump to any start (a lesson starts with its intro, a topic with no intro). The list itself (`TopicList`)
   and the progress strips (`ChapterProgress`) are the same in every arrangement, and the difference is the wrapper alone:

   its shape comes from the screen's arrangement (`outlineShape`):

   - `rail` (`wide`) **the fixed column and its floating panel**: a column of fixed width that does not change (the «الفهرس» (Outline) button, the Chapter's topic chips, and the topic's position), and the outline
     is a panel that floats beside it above the stage, so nothing moves and no size changes. It opens when a precise pointer dwells on the button (150ms) or by click and Enter,
     and closes by itself 400ms after the pointer leaves both the button and the panel, and immediately on a jump, and with Escape, × and a click outside it. One opened from the keyboard
     moves focus into it, and closing returns it to the button.
   - `sheet` (`compact` and the full-screen board) **the sheet**: from the bottom over the screen (a Radix dialog: focus trap, Escape and a click outside it,
     and focus returns to whoever opened it), and nothing moves under it. Its handle and header are dragged down to close it, and a jump to a topic closes it. At
     its bottom are the Explanation language and help (they have no place in the top bar on `compact`).

   The pace is in the control bar, not in the outline. Lesson and topic titles are content in the Explanation language (`lang`) and everything else is in the interface language; the direction is inherited
   by everything from the page (logical properties only). */

/** The outline's shape: `rail` the column and its floating panel, and `sheet` the sheet */
export type OutlineShape = "rail" | "sheet";

/** The outline's shape in every arrangement: the column on `wide` alone, and the sheet on `compact` and the full-screen board */
export function outlineShape(arrangement: Arrangement): OutlineShape {
  return arrangement === "wide" ? "rail" : "sheet";
}

export type OutlineActions = {
  jump: (to: { lesson: string; topic?: string }) => void;
  setPace: (pace: Pace) => void;
  restartTopic: () => void;
};

/** Does the current topic show at a pace other than the session's pace? Then «أعد هذا الموضوع بالوتيرة الجديدة» (Replay this topic at the new pace) is shown. */
export function canRestartAtNewPace(snapshot: SessionSnapshot): boolean {
  return snapshot.topic !== null && snapshot.topicPace !== null && snapshot.topicPace !== snapshot.pace;
}

/* ————— The Chapter's topics: each one's position relative to the current, the progress strips, and the list of lessons and their topics ————— */

type TopicPlace = "before" | "now" | "after";
type FlatTopic = { lesson: string; slug: string; place: TopicPlace };
/** `places` is each topic's position keyed `lesson/topic`, built once with the list */
type ChapterTopics = { flat: FlatTopic[]; current: number; places: ReadonlyMap<string, TopicPlace> };

/** The Chapter's topics in teaching order and each one's position relative to the current: before it, it, or after it. A lesson whose topics have not arrived is not counted as after. */
function useChapterTopics(snapshot: SessionSnapshot, outline: OutlineSource, topics: OutlineModel["topics"]): ChapterTopics {
  const { lesson, topic, phase } = snapshot;
  const { topicsOf } = topics;
  return useMemo(() => {
    const flat: FlatTopic[] = [];
    const finished = phase === "chapter-end";
    let seen = false;
    const lessonIndex = outline.chapter.lessons.findIndex((x) => x.slug === lesson);
    outline.chapter.lessons.forEach((x, i) => {
      const entry = topicsOf(x.slug);
      if (entry?.status !== "ready") return;
      for (const y of entry.topics) {
        const now = !finished && x.slug === lesson && y.slug === topic;
        if (now) seen = true;
        /* With no current topic (the greeting, the intro, the end of a lesson): what is in the earlier lessons is before it, and what is in the current lesson and after is after it */
        const before = finished || (topic ? !seen : lessonIndex >= 0 && i < lessonIndex) || (phase === "lesson-end" && i <= lessonIndex);
        flat.push({ lesson: x.slug, slug: y.slug, place: now ? "now" : before ? "before" : "after" });
      }
    });
    return {
      flat,
      current: flat.findIndex((x) => x.place === "now"),
      places: new Map(flat.map((x) => [placeKey(x.lesson, x.slug), x.place])),
    };
  }, [lesson, topic, phase, outline, topicsOf]);
}

/** A topic chip: what is before the current is ink, the current is green «happening now» (it pulses during the explanation only), and what is after is a line */
function segmentSkin(place: TopicPlace, live: boolean) {
  return place === "before" ? "bg-ink" : place === "now" ? (live ? "bg-live" : "bg-ink-2") : "bg-line";
}

/** «الموضوع 3 من 12 في هذا الفصل» (Topic 3 of 12 in this Chapter), or the number of topics when there is no current topic */
function useChapterPosition({ flat, current }: ChapterTopics) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const total = flat.length;
  return current >= 0
    ? t("chapterTopicOf", { number: number(current + 1), total: number(total) })
    : t("chapterTopics", { count: total, countLabel: number(total) });
}

/** The Chapter's topic strips horizontally (a picture, no interaction) and under them the position written out */
function ChapterProgress({ chapter, live, className }: { chapter: ChapterTopics; live: boolean; className: string }) {
  const position = useChapterPosition(chapter);
  if (chapter.flat.length === 0) return null;
  return (
    <div className={`flex shrink-0 flex-col gap-2.5 ${className}`}>
      <div aria-hidden="true" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${chapter.flat.length}, minmax(0, 1fr))` }}>
        {chapter.flat.map((topic) => (
          <span key={placeKey(topic.lesson, topic.slug)} className={`h-1 rounded-sm ${segmentSkin(topic.place, live)}`} />
        ))}
      </div>
      <p className="text-sm text-ink-2">{position}</p>
    </div>
  );
}

/** The lessons and their topics as rows: the current with its pulse and «يشرح الآن» (Explaining now) (or its state) under it, what is before it a filled disc, and what is after it a circle. `sheet` has larger rows for touch
    on the sheet's surface. A live region announces «يجهّز المواضيع…» (Preparing the topics…) once, and the visible text under each lesson is hidden from the screen reader. */
function TopicList({
  snapshot,
  lang,
  model,
  chapter,
  onJump,
  sheet,
}: {
  snapshot: SessionSnapshot;
  lang: Lang;
  model: OutlineModel;
  chapter: ChapterTopics;
  onJump: (to: { lesson: string; topic?: string }) => void;
  sheet: boolean;
}) {
  const { source: outline, topics, live, nowLabel } = model;
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const contentDir = directionOf(lang);
  const placeOf = (lesson: string, slug: string) => chapter.places.get(placeKey(lesson, slug)) ?? "after";
  return (
    <>
      <p aria-live="polite" className="sr-only">
        {outline.chapter.lessons.some((lesson) => topics.topicsOf(lesson.slug) === undefined) ? t("topicsLoading") : ""}
      </p>
      <ol className={`flex flex-col ${sheet ? "gap-3.5" : "gap-4"}`}>
        {outline.chapter.lessons.map((lesson, lessonIndex) => {
          const entry = topics.topicsOf(lesson.slug);
          const title = titleIn(lesson.title, lang, lesson.slug);
          const here = snapshot.lesson === lesson.slug;
          return (
            <li key={lesson.slug} className="flex flex-col gap-1.5">
              {lessonIndex > 0 && !sheet ? <span aria-hidden="true" className="mx-2 mb-2.5 h-px bg-line" /> : null}
              <button
                type="button"
                aria-current={here && snapshot.topic === null ? "true" : undefined}
                aria-label={t("jumpLesson", { lesson: title })}
                onClick={() => onJump({ lesson: lesson.slug })}
                className={`flex min-h-11 flex-col items-start rounded-md px-2 py-1 text-start transition-colors ${sheet ? "hover:bg-ink/10" : "hover:bg-surface"}`}
              >
                <span className="text-xs text-ink-2">{t("lessonN", { number: number(lessonIndex + 1) })}</span>
                <span lang={lang} dir={contentDir} className="text-[0.9375rem] font-semibold leading-snug text-ink">{title}</span>
              </button>

              {entry === undefined ? (
                <p aria-hidden="true" className="px-2.5 text-sm text-ink-2">{t("topicsLoading")}</p>
              ) : entry.status === "error" ? (
                <div className="flex flex-wrap items-center gap-2 px-2.5 text-sm text-ink-2">
                  <p role="alert">{t("topicsFailed")}</p>
                  <button type="button" onClick={() => topics.retry(lesson)} className="min-h-11 px-2 font-semibold text-ink underline">
                    {t("retry")}
                  </button>
                </div>
              ) : (
                <ol aria-label={title} className="flex flex-col gap-1">
                  {entry.topics.map((topic) => {
                    const place = placeOf(lesson.slug, topic.slug);
                    const now = place === "now";
                    const rest = sheet
                      ? "min-h-[3.25rem] hover:bg-ink/10 focus-visible:bg-ink/10"
                      : "min-h-12 hover:bg-surface focus-visible:bg-surface";
                    return (
                      <li key={topic.slug}>
                        <button
                          type="button"
                          aria-current={now ? "step" : undefined}
                          onClick={() => onJump({ lesson: lesson.slug, topic: topic.slug })}
                          className={`group flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-start transition-colors ${sheet ? "text-[0.9375rem]" : "text-sm"} ${
                            now ? `${sheet ? "min-h-[3.75rem] bg-ink/10" : "min-h-14 bg-surface"} text-ink` : `${rest} ${place === "before" ? "text-ink-2" : "text-ink"}`
                          }`}
                        >
                          <span aria-hidden="true" className="flex w-5 shrink-0 justify-center">
                            {now ? (
                              <PulseDot live={live} pulse={live} className="h-2.5 w-2.5" />
                            ) : place === "before" ? (
                              /* Before the current in teaching order: a filled disc, not a «finished» mark (the core does not know what the student heard topic by topic) */
                              <span className="flex h-5 w-5 items-center justify-center rounded-pill border-2 border-ink-2">
                                <span className="h-2 w-2 rounded-pill bg-ink-2" />
                              </span>
                            ) : (
                              <span className="h-5 w-5 rounded-pill border-2 border-ink-3" />
                            )}
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span lang={lang} dir={contentDir} className={now ? "font-semibold" : ""}>{titleIn(topic.title, lang, topic.slug)}</span>
                            {now ? <span className={`text-xs ${live ? "text-live" : "text-ink-2"}`}>{nowLabel}</span> : null}
                          </span>
                          {now || sheet ? null : (
                            <span aria-hidden="true" className="hidden shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-pressable group-hover:inline-flex group-focus-visible:inline-flex">
                              {t("goHere")}
                              <Chevron className="h-3.5 w-3.5 ltr:-rotate-90 rtl:rotate-90" />
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

/* ————— The outline ————— */

/** How long the pointer waits on the outline button before the floating panel opens (an intent, not a pass-through), and how long after it leaves both the button and the panel before it closes */
const HOVER_OPEN_MS = 150;
const HOVER_CLOSE_MS = 400;

export function Outline({
  model,
  arrangement,
  snapshot,
  lang,
  courseName,
  chapterNo,
}: {
  model: OutlineModel;
  arrangement: Arrangement;
  snapshot: SessionSnapshot;
  lang: Lang;
  courseName: string;
  chapterNo: number;
}) {
  const { open, source: outline } = model;
  const t = useTranslations("Session");
  const locale = useLocale();
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const chapter = useChapterTopics(snapshot, outline, model.topics);
  const position = useChapterPosition(chapter);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const panelId = useId();
  const shape = outlineShape(arrangement);
  const float = useFloat(model, shape === "rail", button, panel);
  const drag = useSheetDrag(() => model.setOpen(false));
  const titleId = useId();
  const { flat, current } = chapter;
  const total = flat.length;
  const sheet = shape === "sheet";

  /* A jump closes the outline, so the stage is visible again */
  const jump = (to: { lesson: string; topic?: string }) => {
    if (sheet) model.setOpen(false);
    else float.close();
    model.actions.jump(to);
  };
  const list = <TopicList snapshot={snapshot} lang={lang} model={model} chapter={chapter} onJump={jump} sheet={sheet} />;
  const close = (className: string) => (
    <button
      type="button"
      data-outline-close
      onClick={sheet ? () => model.setOpen(false) : float.close}
      aria-label={t("closeOutline")}
      title={t("closeOutline")}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors ${className}`}
    >
      <CloseIcon className="h-5 w-5" />
    </button>
  );

  if (sheet) {
    return (
      <Dialog.Root open={open} onOpenChange={model.setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay data-theme="dark" data-surface="session" className="bcn-menu-overlay fixed inset-0 z-40 bg-ground/70" />
          <Dialog.Content
            asChild
            dir={directionOf(locale)}
            data-theme="dark"
            data-surface="session"
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              model.opener()?.focus();
            }}
          >
            {/* On a portrait tablet at the screen column's width in its middle */}
            <motion.div
              {...drag.sheet}
              className="bcn-sheet fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-session-column flex-col rounded-t-[1.5rem] bg-surface-3 text-ink shadow-lift"
            >
              <SheetGrab drag={drag}>
                <div className="flex min-w-0 flex-1 flex-col leading-snug">
                  <Dialog.Title className="text-lg font-bold tracking-tight text-ink">{t("outlineTitle")}</Dialog.Title>
                  <p className="truncate text-[0.8125rem] text-ink-2">{t("courseChapter", { course: courseName, number: number(chapterNo) })}</p>
                </div>
                <Dialog.Close asChild>{close("hover:bg-ink/10")}</Dialog.Close>
              </SheetGrab>

              <ChapterProgress chapter={chapter} live={model.live} className="px-5 pb-3.5" />
              <div className="min-h-0 flex-1 overflow-y-auto border-t border-line px-3 pb-3 pt-3.5">{list}</div>

              <div className="flex shrink-0 items-center gap-2.5 border-t border-line px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-3">
                <p className="flex min-w-0 flex-1 items-center gap-2 text-[0.8125rem] text-ink-2">
                  <GlobeIcon className="h-4 w-4 shrink-0" />
                  {t(`explainedIn.${lang}`)}
                </p>
                <a
                  href={whatsappHref(t("supportContext", { course: courseName, number: number(chapterNo) }))}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t("supportLabel")}
                  className="inline-flex h-11 shrink-0 items-center gap-2 rounded-pill border border-line px-4 text-sm font-medium text-ink transition-colors hover:bg-ink/10"
                >
                  <WhatsappIcon className="h-[18px] w-[18px]" />
                  {t("help")}
                </a>
              </div>
            </motion.div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  return (
    /* Escape folds it from the button too, not from the panel alone: opening by click keeps focus on the button */
    <div
      onKeyDown={(event) => {
        if (event.key === "Escape" && open && !event.defaultPrevented) {
          event.preventDefault();
          float.close();
        }
      }}
      className="relative flex w-[4.5rem] shrink-0 self-stretch [grid-area:rail]"
    >
      <nav aria-label={t("outlineList")} className="flex min-h-0 w-full flex-col items-center gap-4 rounded-lg border border-line bg-panel pb-4 pt-2">
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onPointerEnter={float.hoverIn}
          onPointerLeave={float.hoverOut}
          onClick={float.click}
          className={`flex w-[3.75rem] flex-col items-center gap-0.5 rounded-md pb-1.5 pt-2 text-[0.6875rem] font-medium text-ink transition-colors hover:bg-surface ${open ? "bg-surface" : ""}`}
        >
          <ListIcon className="h-[22px] w-[22px]" />
          {t("outline")}
        </button>

        {/* The Chapter's topic chips: lesson by lesson with a separator between them. A picture, no interaction; its text is for the screen reader and the count is written under it */}
        <div role="img" aria-label={position} className="flex min-h-0 flex-1 flex-col items-center gap-2 overflow-hidden">
          {outline.chapter.lessons.map((lesson, i) => {
            const mine = flat.filter((topic) => topic.lesson === lesson.slug);
            if (mine.length === 0) return null;
            return (
              <div key={lesson.slug} className="flex min-h-0 flex-col items-center gap-2">
                {i > 0 ? <span className="my-0.5 h-px w-[1.125rem] shrink-0 bg-line" /> : null}
                {mine.map((topic) => (
                  <span key={topic.slug} className="relative flex h-[1.375rem] min-h-1 w-2 shrink">
                    {topic.place === "now" && model.live ? <span className="absolute inset-0 rounded-sm bg-live motion-safe:animate-speak" /> : null}
                    <span className={`relative h-full w-full rounded-sm ${segmentSkin(topic.place, model.live)}`} />
                  </span>
                ))}
              </div>
            );
          })}
        </div>

        <p aria-hidden="true" className="mt-auto text-center text-xs leading-snug text-ink-2">
          <span className="block text-[0.9375rem] font-semibold text-ink">
            {current >= 0 ? t("lessonPosition", { number: number(current + 1), total: number(total) }) : number(total)}
          </span>
          {t("topicsShort")}
        </p>
      </nav>

      {open ? (
        <section
          ref={panel}
          id={panelId}
          aria-labelledby={titleId}
          onPointerEnter={float.hoverIn}
          onPointerLeave={float.hoverOut}
          className="absolute inset-y-0 start-[calc(100%+1rem)] z-30 flex w-[23rem] flex-col overflow-hidden rounded-lg border border-line bg-panel shadow-lift animate-board-in"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-line py-3 pe-2.5 ps-5">
            <div className="flex min-w-0 flex-1 flex-col leading-snug">
              <h2 id={titleId} className="text-base font-semibold text-ink">{t("outlineTitle")}</h2>
              <p className="text-sm text-ink-2">
                {t("outlineSummary", {
                  number: number(chapterNo),
                  lessons: outline.chapter.lessons.length,
                  lessonsLabel: number(outline.chapter.lessons.length),
                  topics: total,
                  topicsLabel: number(total),
                })}
              </p>
            </div>
            {close("hover:bg-surface")}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3.5">{list}</div>
          <ChapterProgress chapter={chapter} live={model.live} className="border-t border-line px-5 pb-4 pt-4" />
        </section>
      ) : null}
    </div>
  );
}

/** The floating panel (`rail`): opening it by hover and click, closing it by timer and click outside, and where focus goes. `enabled` in `rail` alone */
function useFloat(
  model: OutlineModel,
  enabled: boolean,
  button: RefObject<HTMLButtonElement | null>,
  panel: RefObject<HTMLElement | null>,
) {
  const { open } = model;
  /* The intent and close timers: the mouse pointer alone (touch has no hover, so click toggles) */
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
  }, []);
  const latest = useRef(model);
  useEffect(() => {
    latest.current = model;
  });

  /* Opened from the keyboard: focus to the panel (the close button is the first thing in it). Closed while focus is in it (or it fell with its disappearance): it returns to the button */
  const focusIn = useRef(false);
  const focusBack = useRef(false);
  /* Opened by hover: the first click on the button pins it, not folds it (the student meant to open it) */
  const openedBy = useRef<"hover" | "click">("click");
  const close = useCallback(() => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    if (!latest.current.open) return;
    const active = document.activeElement;
    focusBack.current = panel.current !== null && active !== null && panel.current.contains(active);
    latest.current.setOpen(false);
  }, [panel]);
  useLayoutEffect(() => {
    if (open && focusIn.current) {
      focusIn.current = false;
      panel.current?.querySelector<HTMLElement>("[data-outline-close]")?.focus();
    }
    if (!open && focusBack.current) {
      focusBack.current = false;
      button.current?.focus();
    }
  }, [open, button, panel]);

  /* A click outside the button and panel closes it (and focus stays where the student clicked) */
  useEffect(() => {
    if (!open || !enabled) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || panel.current?.contains(target) || button.current?.contains(target)) return;
      close();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open, enabled, close, button, panel]);

  return {
    close,
    hoverIn: (event: React.PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(closeTimer.current);
      if (latest.current.open) return;
      clearTimeout(openTimer.current);
      openTimer.current = setTimeout(() => {
        if (!button.current || latest.current.open) return;
        openedBy.current = "hover";
        latest.current.openFrom(button.current);
      }, HOVER_OPEN_MS);
    },
    hoverOut: (event: React.PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(openTimer.current);
      if (!latest.current.open) return;
      clearTimeout(closeTimer.current);
      closeTimer.current = setTimeout(close, HOVER_CLOSE_MS);
    },
    click: (event: React.MouseEvent<HTMLButtonElement>) => {
      clearTimeout(openTimer.current);
      if (latest.current.open) {
        if (openedBy.current === "hover" && event.detail !== 0) {
          openedBy.current = "click";
          return;
        }
        close();
        return;
      }
      /* Enter and Space are a click with no pointer (`detail === 0`): focus moves to the panel */
      focusIn.current = event.detail === 0;
      openedBy.current = "click";
      latest.current.openFrom(event.currentTarget);
    },
  };
}
