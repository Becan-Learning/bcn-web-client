import { describe, expect, it } from "vitest";
import type { ChapterLesson } from "@becan/player";
import { inLesson, snapshot } from "@/lib/session/snapshot.test-helper";
import { answersInPanel, continuesInChat, positionParts, screenPlace, topicPagesIn } from "./session-screen";

/* What the screen model derives without React: the student's position, the topic's pages, where «كمّل» (Continue) is, and what each layout says of the position. */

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

describe("continuesInChat: where Continue goes", () => {
  const discussing = inLesson({ discussion: { open: true } as never });
  it("is in the open panel during a Discussion, and in the bar when the panel is closed or the Session ended", () => {
    expect(continuesInChat(discussing, true)).toBe(true);
    expect(continuesInChat(discussing, false)).toBe(false);
    expect(continuesInChat(inLesson({ discussion: { open: true } as never, ended: "idle" }), true)).toBe(false);
    expect(continuesInChat(inLesson(), true)).toBe(false);
    expect(continuesInChat(null, true)).toBe(false);
  });
});

describe("positionParts: how much of the student's position each layout says", () => {
  const inTopic = { lesson: 1, topic: { number: 2, total: 3 } };
  it.each([
    ["wide", ["chapter", "lesson", "topic"]],
    ["tablet", ["course", "chapter", "topic"]],
    ["phone", ["lesson", "topic"]],
    ["short-phone", ["lesson", "topic"]],
    ["phone-landscape", ["topic"]],
    ["board", ["lesson", "topic"]],
  ] as const)("in %s", (arrangement, parts) => {
    expect(positionParts(arrangement, inTopic)).toEqual(parts);
  });

  it("says the Lesson when no Topic plays, and the Chapter before the Lesson is known", () => {
    for (const arrangement of ["wide", "tablet", "phone", "short-phone", "phone-landscape", "board"] as const) {
      expect(positionParts(arrangement, { lesson: 1, topic: null }).at(-1)).toBe("lesson");
      expect(positionParts(arrangement, { lesson: null, topic: null }).at(-1)).toBe("chapter");
    }
  });
});

describe("answersInPanel", () => {
  it("gives the slides' place to the answers on an upright phone alone, while a Checkpoint waits", () => {
    const all = ["wide", "tablet", "phone", "short-phone", "phone-landscape", "board"] as const;
    expect(all.filter((arrangement) => answersInPanel(arrangement, true))).toEqual(["phone", "short-phone"]);
    expect(all.filter((arrangement) => answersInPanel(arrangement, false))).toEqual([]);
  });
});
