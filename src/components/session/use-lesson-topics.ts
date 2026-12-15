"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChapterLesson, ChapterManifest, LessonManifest, LessonTopic } from "@becan/player";

/* The index source: `chapter.json` gives the lessons and their titles, while each lesson's topics come from its own `lesson.json`
   (the core fetches it only when it enters the lesson). It fetches with the same loader the core reads with. */
export type OutlineSource = {
  chapter: ChapterManifest;
  loadLesson: (lesson: ChapterLesson) => Promise<LessonManifest>;
};

type TopicsEntry = { status: "ready"; topics: LessonTopic[] } | { status: "error" };

/**
 * The chapter lessons' topics for the lesson index. The current lesson takes its topics from the session snapshot (`current`), and the rest are fetched
 * once when the index opens or the slides are shown for the first time (`enabled`) and are kept; while fetching there is no entry (loading), and after a failure an `error` entry
 * lets `retry` fetch it again.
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

  /** A lesson's topics: the current one's from the snapshot, others' from what was fetched; `undefined` while it is being fetched. Its identity is stable unless what it reads changes, so what is derived from it
      in the index and the slides is kept and not recomputed on every snapshot. */
  const topicsOf = useCallback(
    (slug: string): TopicsEntry | undefined =>
      current?.lesson === slug ? { status: "ready", topics: current.topics } : entries[slug],
    [current, entries],
  );

  return useMemo(() => ({ topicsOf, retry }), [topicsOf, retry]);
}

/** What `useLessonTopics` returns: created once in the screen and passed to the index (the column and the sheet) and to the slides. */
export type LessonTopicsState = ReturnType<typeof useLessonTopics>;
