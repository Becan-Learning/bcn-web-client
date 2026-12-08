"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChapterLesson, ChapterManifest, LessonManifest, LessonTopic } from "@becan/player";

/* مصدر الفهرس: `chapter.json` يعطي الدروس وعناوينها، أما مواضيع كل درس فمن `lesson.json` الخاص به
   (النواة لا تجلبه إلا حين تدخل الدرس). الجلب بالمحمِّل نفسه الذي تقرأ به النواة. */
export type OutlineSource = {
  chapter: ChapterManifest;
  loadLesson: (lesson: ChapterLesson) => Promise<LessonManifest>;
};

type TopicsEntry = { status: "ready"; topics: LessonTopic[] } | { status: "error" };

/**
 * مواضيع دروس الفصل لفهرس الحصة. الدرس الجاري يأخذ مواضيعه من لقطة الجلسة (`current`)، والبقية تُجلب
 * مرة واحدة حين يُفتح الفهرس أو تُعرض السلايدات أول مرة (`enabled`) وتُحفظ؛ أثناء الجلب لا مدخل (تحميل)، وبعد الفشل مدخل `error`
 * يعيد `retry` جلبه.
 */
export function useLessonTopics(outline: OutlineSource | undefined, enabled: boolean, current: LessonManifest | null) {
  const [entries, setEntries] = useState<Record<string, TopicsEntry>>({});
  const requested = useRef(new Set<string>());

  const load = useCallback((lesson: ChapterLesson) => {
    if (!outline || requested.current.has(lesson.slug)) return;
    requested.current.add(lesson.slug);
    outline.loadLesson(lesson).then(
      (manifest) => setEntries((all) => ({ ...all, [lesson.slug]: { status: "ready", topics: manifest.topics } })),
      (error) => {
        console.error("Failed to load a lesson's topics:", error);
        setEntries((all) => ({ ...all, [lesson.slug]: { status: "error" } }));
      },
    );
  }, [outline]);

  useEffect(() => {
    if (!outline || !enabled) return;
    for (const lesson of outline.chapter.lessons) {
      if (lesson.slug !== current?.lesson) load(lesson);
    }
  }, [outline, enabled, current?.lesson, load]);

  const retry = useCallback((lesson: ChapterLesson) => {
    requested.current.delete(lesson.slug);
    setEntries((all) => Object.fromEntries(Object.entries(all).filter(([slug]) => slug !== lesson.slug)));
    load(lesson);
  }, [load]);

  /** مواضيع درس: الجاري من اللقطة، وغيره مما جُلب؛ `undefined` ما دام يُجلب. هويته تثبت ما لم يتغيّر ما يقرؤه، فما يُشتقّ منه
      في الفهرس والسلايدات يُحفظ ولا يُعاد حسابه مع كل لقطة. */
  const topicsOf = useCallback(
    (slug: string): TopicsEntry | undefined =>
      current?.lesson === slug ? { status: "ready", topics: current.topics } : entries[slug],
    [current, entries],
  );

  return useMemo(() => ({ topicsOf, retry }), [topicsOf, retry]);
}

/** ما يعيده `useLessonTopics`: يُنشأ مرة واحدة في الشاشة ويُمرَّر إلى الفهرس (العمود والورقة) وإلى السلايدات. */
export type LessonTopicsState = ReturnType<typeof useLessonTopics>;
