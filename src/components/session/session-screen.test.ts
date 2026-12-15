import { describe, expect, it } from "vitest";
import type { ChapterLesson } from "@becan/player";
import { inLesson, snapshot } from "@/lib/session/snapshot.test-helper";
import { chatPlacement, offersStageHint, screenPlace, topicPagesIn } from "./session-screen";

/* What the screen model derives without React: the student's position, the topic's pages, where the chat and «كمّل» (Continue) are, and the board hint. */

const lessons = [
  { slug: "l0", release: "R0", title: { ar: "صفر", en: "Zero" } },
  { slug: "l1", release: "20261201-1200", title: { ar: "الأول", en: "First" } },
] as ChapterLesson[];

describe("screenPlace: where the student is in the Chapter", () => {
  it("knows nothing before the first snapshot, nor in a Lesson the Chapter does not list", () => {
    expect(screenPlace(null, lessons, "en")).toEqual({ lesson: null, topic: null, title: null, topicEntry: null });
    expect(screenPlace(snapshot({ lesson: "elsewhere" }), lessons, "en").lesson).toBeNull();
  });

  it("numbers the Lesson in the Chapter and the Topic among the Lesson's Topics, and titles it in the Explanation language", () => {
    const place = screenPlace(inLesson({ topic: "b" }), lessons, "ar");
    expect(place.lesson).toBe(2);
    expect(place.topic).toEqual({ number: 2, total: 2 });
    expect(place.title).toBe("Beta");
    expect(place.topicEntry).toMatchObject({ slug: "b" });
  });

  it("is the Lesson with its own title when no Topic plays, and no Topic for one the Lesson does not have", () => {
    expect(screenPlace(inLesson({ topic: null }), lessons, "en")).toMatchObject({ lesson: 2, topic: null, title: "First" });
    expect(screenPlace(inLesson({ topic: "gone" }), lessons, "en")).toMatchObject({ topic: null, topicEntry: null, title: "First" });
  });
});

describe("topicPagesIn: the pages of the file on show that the Topic teaches", () => {
  const topic = { slides: [{ file: "a.pdf", pages: [2, 3] }, { file: "b.pdf", pages: [9] }, { file: "a.pdf", pages: [7] }] } as never;
  it("gathers the Topic's ranges in that file only", () => {
    expect(topicPagesIn(topic, "a.pdf")).toEqual([2, 3, 7]);
    expect(topicPagesIn(topic, "b.pdf")).toEqual([9]);
  });
  it("is empty with no Topic, no file on show, or a Topic with no slides", () => {
    expect(topicPagesIn(null, "a.pdf")).toEqual([]);
    expect(topicPagesIn(topic, null)).toEqual([]);
    expect(topicPagesIn({} as never, "a.pdf")).toEqual([]);
  });
});

describe("chatPlacement: where the chat and Continue go", () => {
  const discussing = inLesson({ discussion: { open: true } as never });
  const base = { arrangement: "wide" as const, chatShown: true, slidesShown: true, slidesFirst: false, snapshot: discussing };

  it("folds the chat to its header on a wide screen when the student asks for the slides over it", () => {
    expect(chatPlacement({ ...base, slidesFirst: true }).collapsed).toBe(true);
    expect(chatPlacement(base).collapsed).toBe(false);
    expect(chatPlacement({ ...base, slidesFirst: true, slidesShown: false }).collapsed).toBe(false);
    expect(chatPlacement({ ...base, slidesFirst: true, arrangement: "compact" }).collapsed).toBe(false);
  });

  it("puts Continue in the open panel during a Discussion, and back in the bar when the panel is folded, closed or the Session ended", () => {
    expect(chatPlacement(base).continueHere).toBe(true);
    expect(chatPlacement({ ...base, slidesFirst: true }).continueHere).toBe(false);
    expect(chatPlacement({ ...base, chatShown: false }).continueHere).toBe(false);
    expect(chatPlacement({ ...base, snapshot: inLesson({ discussion: { open: true } as never, ended: "idle" }) }).continueHere).toBe(false);
    expect(chatPlacement({ ...base, snapshot: inLesson() }).continueHere).toBe(false);
    expect(chatPlacement({ ...base, snapshot: null }).continueHere).toBe(false);
  });
});

describe("offersStageHint", () => {
  const ready = { askReady: true, askBlocked: false, chatShown: false };
  it("hints a tap on the Stage in a Topic or an intro, while Ask is ready, open to questions, and the panel closed", () => {
    expect(offersStageHint({ ...ready, snapshot: inLesson() })).toBe(true);
    expect(offersStageHint({ ...ready, snapshot: inLesson({ phase: "intro" }) })).toBe(true);
  });
  it("says nothing otherwise", () => {
    expect(offersStageHint({ ...ready, snapshot: snapshot({ phase: "greeting" }) })).toBe(false);
    expect(offersStageHint({ ...ready, snapshot: null })).toBe(false);
    expect(offersStageHint({ ...ready, askReady: false, snapshot: inLesson() })).toBe(false);
    expect(offersStageHint({ ...ready, askBlocked: true, snapshot: inLesson() })).toBe(false);
    expect(offersStageHint({ ...ready, chatShown: true, snapshot: inLesson() })).toBe(false);
  });
});
