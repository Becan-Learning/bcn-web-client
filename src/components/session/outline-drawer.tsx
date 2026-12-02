"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Dialog, RadioGroup } from "radix-ui";
import type { Lang, Pace, SessionSnapshot } from "@becan/player";
import { CloseIcon } from "@/components/becan/icons";
import { useLessonTopics, type OutlineSource } from "./use-lesson-topics";

/* فهرس الفصل: دروسه ومواضيعه، والقفز إلى أي بداية (الدرس يبدأ بمقدّمته، والموضوع بلا مقدّمة)، ومعه وتيرة الشرح.

   Radix للآليات وحدها (حبس التركيز · Escape · البوابة). على الجوال لوحٌ من الأسفل (الثلث السفلي متناول الإبهام،
   النمط ١٠) وعلى الشاشة الأعرض لوحٌ من حافة النهاية. اللوح داخل البوابة فيعيد سطح الجلسة الداكن بنفسه.
   عناوين الدروس والمواضيع محتوى بلغة الشرح (`lang`)، وما سواها بلغة الواجهة. */

export type OutlineActions = {
  jump: (to: { lesson: string; topic?: string }) => void;
  setPace: (pace: Pace) => void;
  restartTopic: () => void;
};

/** كم ننتظر استقرار الاختيار قبل أن تأخذ الجلسة الوتيرة: Radix يختار الراديو عند التركيز بالسهم، فالتنقّل بين
    ثلاثة خيارات لا يكتب `PUT /me/pace` عند كل محطة بل مرة واحدة عند القرار. */
export const PACE_SETTLE_MS = 400;

const PACES = ["detailed", "standard", "revision"] as const satisfies readonly Pace[];

const SECONDARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill border border-line bg-surface px-6 font-semibold text-ink hover:bg-surface-2";
const ROW =
  "flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-1.5 text-start leading-base text-ink hover:bg-surface-2 aria-[current=true]:bg-panel aria-[current=true]:font-semibold";

/** هل عرض الموضوع الجاري بوتيرة غير وتيرة الجلسة؟ حينها يُعرض «أعد هذا الموضوع بالوتيرة الجديدة». */
export function canRestartAtNewPace(snapshot: SessionSnapshot): boolean {
  return snapshot.topic !== null && snapshot.topicPace !== null && snapshot.topicPace !== snapshot.pace;
}

export function OutlineDrawer({
  open,
  onOpenChange,
  onCloseAutoFocus,
  snapshot,
  lang,
  outline,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  snapshot: SessionSnapshot;
  /** لغة الشرح: عناوين الدروس والمواضيع محتوى بلغتها */
  lang: Lang;
  outline: OutlineSource;
  actions: OutlineActions;
}) {
  const t = useTranslations("Session");
  const locale = useLocale();
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const paceLabelId = useId();
  const [chosenPace, setChosenPace] = useState<Pace | null>(null);
  const pendingPace = useRef<Pace | null>(null);
  const paceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const currentPace = useRef(snapshot.pace);
  const commitTo = useRef(actions.setPace);
  useEffect(() => {
    currentPace.current = snapshot.pace;
    commitTo.current = actions.setPace;
  });
  /* الاختيار المستقر وحده يغيّر وتيرة الجلسة؛ وما لم يتغيّر عمّا في الجلسة لا يُرسَل */
  const settlePace = useCallback(() => {
    clearTimeout(paceTimer.current);
    const pace = pendingPace.current;
    pendingPace.current = null;
    setChosenPace(null);
    if (pace !== null && pace !== currentPace.current) commitTo.current(pace);
  }, []);
  const choosePace = (pace: Pace) => {
    pendingPace.current = pace;
    setChosenPace(pace);
    clearTimeout(paceTimer.current);
    paceTimer.current = setTimeout(settlePace, PACE_SETTLE_MS);
  };
  useEffect(() => () => clearTimeout(paceTimer.current), []);
  const { topicsOf, retry } = useLessonTopics(outline, open, snapshot.manifest);
  const loadingTopics = outline.chapter.lessons.some((lesson) => topicsOf(lesson.slug) === undefined);
  const uiDir = locale === "ar" ? "rtl" : "ltr";
  const contentDir = lang === "ar" ? "rtl" : "ltr";

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        /* إغلاق اللوح قرار: ما اختاره الطالب ولم يستقر بعد يُعتمد الآن */
        if (!next) settlePace();
        onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay
          data-theme="dark"
          data-surface="session"
          className="bcn-menu-overlay fixed inset-0 z-40 bg-ground/80"
        />
        <Dialog.Content
          dir={uiDir}
          data-theme="dark"
          data-surface="session"
          aria-describedby={undefined}
          onCloseAutoFocus={onCloseAutoFocus}
          className="bcn-sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col gap-5 overflow-y-auto rounded-t-xl border-t border-line bg-surface-3 p-4 text-ink shadow-lift md:inset-y-0 md:start-auto md:end-0 md:max-h-none md:w-96 md:rounded-none md:border-s md:border-t-0"
        >
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="ps-2 text-xl font-bold text-ink">{t("outlineTitle")}</Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t("closeOutline")}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-pill border border-line text-ink hover:bg-surface-2"
              >
                <CloseIcon />
              </button>
            </Dialog.Close>
          </div>

          {/* منطقة حيّة دائمة: يُعلَن «يجهّز المواضيع…» لقارئ الشاشة مرة واحدة، والنصّ المرئي تحت كل درس مخفي عنه */}
          <p aria-live="polite" className="sr-only">{loadingTopics ? t("topicsLoading") : ""}</p>

          <section aria-labelledby={paceLabelId} className="flex flex-col gap-3">
            <h3 id={paceLabelId} className="ps-2 text-sm font-semibold text-ink-2">{t("pace")}</h3>
            <RadioGroup.Root
              value={chosenPace ?? snapshot.pace}
              onValueChange={(value) => choosePace(value as Pace)}
              aria-labelledby={paceLabelId}
              dir={uiDir}
              className="flex items-center gap-0.5 self-start rounded-pill bg-surface p-0.5"
            >
              {PACES.map((pace) => (
                <RadioGroup.Item
                  key={pace}
                  value={pace}
                  className="inline-flex h-11 items-center rounded-pill px-4 text-sm font-semibold text-ink-2 transition-colors hover:text-ink aria-checked:bg-ink aria-checked:text-ground"
                >
                  {t(`paceOptions.${pace}`)}
                </RadioGroup.Item>
              ))}
            </RadioGroup.Root>
            <p className="ps-2 text-sm leading-base text-ink-2">{t("paceHint")}</p>
            {canRestartAtNewPace(snapshot) ? (
              <Dialog.Close asChild>
                <button
                  type="button"
                  onClick={() => {
                    settlePace();
                    actions.restartTopic();
                  }}
                  className={`${SECONDARY} self-start`}
                >
                  {t("restartTopic")}
                </button>
              </Dialog.Close>
            ) : null}
          </section>

          <nav aria-label={t("outlineList")}>
            <ol className="flex flex-col gap-3">
              {outline.chapter.lessons.map((lesson, lessonIndex) => {
                const here = snapshot.lesson === lesson.slug;
                const entry = topicsOf(lesson.slug);
                const title = lesson.title[lang];
                return (
                  <li key={lesson.slug} className="flex flex-col gap-1">
                    <Dialog.Close asChild>
                      <button
                        type="button"
                        aria-current={here && snapshot.topic === null ? "true" : undefined}
                        aria-label={t("jumpLesson", { lesson: title })}
                        onClick={() => actions.jump({ lesson: lesson.slug })}
                        className={`${ROW} font-bold`}
                      >
                        <span aria-hidden="true" className="shrink-0 text-ink-2">{number(lessonIndex + 1)}</span>
                        <span lang={lang} dir={contentDir}>{title}</span>
                      </button>
                    </Dialog.Close>

                    {entry === undefined ? (
                      <p aria-hidden="true" className="ms-6 px-3 text-sm text-ink-2">{t("topicsLoading")}</p>
                    ) : entry.status === "error" ? (
                      <div className="ms-6 flex flex-wrap items-center gap-2 px-3 text-sm text-ink-2">
                        <p role="alert">{t("topicsFailed")}</p>
                        <button type="button" onClick={() => retry(lesson)} className="min-h-11 px-2 font-semibold text-ink underline">
                          {t("retry")}
                        </button>
                      </div>
                    ) : (
                      <ol aria-label={title} className="ms-6 flex flex-col border-s border-line ps-1">
                        {entry.topics.map((topic, topicIndex) => (
                          <li key={topic.slug}>
                            <Dialog.Close asChild>
                              <button
                                type="button"
                                aria-current={here && snapshot.topic === topic.slug ? "true" : undefined}
                                onClick={() => actions.jump({ lesson: lesson.slug, topic: topic.slug })}
                                className={ROW}
                              >
                                <span aria-hidden="true" className="shrink-0 text-ink-2">{number(topicIndex + 1)}</span>
                                <span lang={lang} dir={contentDir}>{topic.title[lang]}</span>
                              </button>
                            </Dialog.Close>
                          </li>
                        ))}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
