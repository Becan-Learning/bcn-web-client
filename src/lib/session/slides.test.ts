import { describe, expect, it } from "vitest";
import {
  DEFAULT_SLIDE_RATIO,
  centerDelta,
  clampPage,
  feedPages,
  slideMark,
  slideFileUrl,
  shownSlide,
  slideRatio,
  explainTarget,
  topicCount,
  zoomKeyTarget,
  type LessonTopicsEntry,
} from "./slides";

describe("slideRatio", () => {
  it("reads the real page ratio", () => {
    expect(slideRatio(1920, 1080)).toBeCloseTo(16 / 9);
    expect(slideRatio(720, 540)).toBeCloseTo(4 / 3);
    expect(slideRatio(595, 842)).toBeLessThan(1);
  });

  it("falls back to 4:3 for unusable dimensions", () => {
    expect(slideRatio(0, 540)).toBe(DEFAULT_SLIDE_RATIO);
    expect(slideRatio(720, 0)).toBe(DEFAULT_SLIDE_RATIO);
    expect(slideRatio(NaN, 540)).toBe(DEFAULT_SLIDE_RATIO);
    expect(slideRatio(-1, -1)).toBe(DEFAULT_SLIDE_RATIO);
    expect(DEFAULT_SLIDE_RATIO).toBeCloseTo(4 / 3);
  });
});

describe("the feed", () => {
  it("is every page of the file in file order, and nothing before the file's length is known", () => {
    expect(feedPages(4)).toEqual([1, 2, 3, 4]);
    expect(feedPages(0)).toEqual([]);
  });

  it("marks the slide the explanation is on, then the topic's other slides, and leaves the rest alone", () => {
    const marks = (now: number | null, topicPages: number[]) => feedPages(5).map((page) => slideMark(page, { now, topicPages }));
    expect(marks(3, [2, 3, 4])).toEqual(["other", "topic", "now", "topic", "other"]);
    /* The current slide need not be one the topic lists, and before a topic there is none */
    expect(marks(5, [2])).toEqual(["other", "topic", "other", "other", "now"]);
    expect(marks(null, [])).toEqual(["other", "other", "other", "other", "other"]);
  });

  it("counts the topic's slides once each and within the file", () => {
    expect(topicCount([2, 3, 3, 5], 20)).toBe(3);
    expect(topicCount([0, 2, 25], 20)).toBe(1);
    expect(topicCount([], 20)).toBe(0);
  });

  it("keeps a page inside the file, with no upper bound before its length is known", () => {
    expect(clampPage(99, 10)).toBe(10);
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(99, 0)).toBe(99);
  });
});

describe("centering", () => {
  it("returns how far to scroll to centre an item", () => {
    expect(centerDelta(0, 400, 500, 100)).toBe(350);
    expect(centerDelta(100, 400, 0, 100)).toBe(-250);
    expect(centerDelta(0, 400, 150, 100)).toBe(0);
  });
});

describe("the source page of the Session", () => {
  const page = { file: "ch18.pdf", page: 4 };
  const at = (over: object) => ({ slide: null, loading: false, ...over }) as never;
  it("shows the snapshot's slide, and none when the content lists none", () => {
    expect(shownSlide(null, at({ slide: page }))).toEqual(page);
    expect(shownSlide(page, at({ slide: null }))).toBeNull();
    expect(shownSlide(null, null)).toBeNull();
  });

  it("keeps the last page while the core loads (no player yet, or a Jump's Lesson), and takes a new one at once", () => {
    expect(shownSlide(page, null)).toEqual(page);
    expect(shownSlide(page, at({ loading: true }))).toEqual(page);
    const next = { file: "ch18.pdf", page: 9 };
    expect(shownSlide(page, at({ loading: true, slide: next }))).toEqual(next);
  });

  it("builds the file's URL in the Chapter's base folder, from the origin the JSON comes from", () => {
    expect(slideFileUrl("/cdn", "demo-ifrs", 18, "revenue.pdf")).toBe("/cdn/courses/demo-ifrs/ch_18/base/sources/revenue.pdf");
    expect(slideFileUrl("https://cdn.example.com", "c", 2, "مصادر/الفصل 2.pdf"))
      .toBe("https://cdn.example.com/courses/c/ch_2/base/sources/%D9%85%D8%B5%D8%A7%D8%AF%D8%B1/%D8%A7%D9%84%D9%81%D8%B5%D9%84%202.pdf");
  });
});

describe("explainTarget", () => {
  const topic = (slug: string, slides: { file: string; pages: number[] }[]) =>
    ({ slug, title: { ar: `عنوان ${slug}`, en: `Title ${slug}` }, checkpoint: false, slide: null, slides, duration_ms: {} }) as never;
  const ready = (...topics: ReturnType<typeof topic>[]): LessonTopicsEntry => ({ status: "ready", topics });
  const lessons = [{ slug: "l1" }, { slug: "l2" }];
  const entries: Record<string, LessonTopicsEntry> = {
    l1: ready(topic("a", [{ file: "deck.pdf", pages: [1, 2] }]), topic("b", [{ file: "deck.pdf", pages: [3] }])),
    l2: ready(topic("c", [{ file: "deck.pdf", pages: [3, 4] }, { file: "other.pdf", pages: [1] }])),
  };
  const ask = (over: Partial<Parameters<typeof explainTarget>[0]> = {}) =>
    explainTarget({
      lessons,
      topicsOf: (slug) => entries[slug],
      slide: { file: "deck.pdf", page: 4 },
      playing: { lesson: "l1", topic: "a" },
      lang: "en",
      ...over,
    });

  it("is the first Topic in teaching order that teaches the Slide, with its title in the Explanation language", () => {
    expect(ask({ slide: { file: "deck.pdf", page: 3 } })).toEqual({ lesson: "l1", topic: "b", title: "Title b" });
    expect(ask({ slide: { file: "deck.pdf", page: 3 }, lang: "ar" })).toEqual({ lesson: "l1", topic: "b", title: "عنوان b" });
    expect(ask({ slide: { file: "other.pdf", page: 1 } })).toEqual({ lesson: "l2", topic: "c", title: "Title c" });
  });

  it("is null for a Slide no Topic teaches", () => {
    expect(ask({ slide: { file: "deck.pdf", page: 9 } })).toBeNull();
    expect(ask({ slide: { file: "missing.pdf", page: 1 } })).toBeNull();
  });

  it("is null on the Topic that is playing, in any moment that has a Topic, and not when no Topic plays", () => {
    const slide = { file: "deck.pdf", page: 2 };
    expect(ask({ slide, playing: { lesson: "l1", topic: "a" } })).toBeNull();
    expect(ask({ slide, playing: { lesson: "l1", topic: "b" } })).toEqual({ lesson: "l1", topic: "a", title: "Title a" });
    /* the same Topic slug in another Lesson is another Topic */
    expect(ask({ slide, playing: { lesson: "l2", topic: "a" } })?.topic).toBe("a");
    expect(ask({ slide, playing: { lesson: "l1", topic: null } })?.topic).toBe("a");
    expect(ask({ slide, playing: null })?.topic).toBe("a");
  });

  it("is null while any Lesson's Topics are loading or failed, even if a loaded Lesson teaches the Slide", () => {
    const slide = { file: "deck.pdf", page: 1 };
    expect(ask({ slide, playing: null })?.topic).toBe("a");
    expect(ask({ slide, playing: null, topicsOf: (slug) => (slug === "l2" ? undefined : entries[slug]) })).toBeNull();
    expect(ask({ slide, playing: null, topicsOf: (slug) => (slug === "l2" ? { status: "error" } : entries[slug]) })).toBeNull();
  });
});

describe("zoomKeyTarget: the keys of the large view of a slide", () => {
  it("steps with the arrows in the interface's direction: left is next in Arabic, right is next in English", () => {
    expect(zoomKeyTarget("ArrowLeft", "ar", 4, 10)).toBe(5);
    expect(zoomKeyTarget("ArrowRight", "ar", 4, 10)).toBe(3);
    expect(zoomKeyTarget("ArrowRight", "en", 4, 10)).toBe(5);
    expect(zoomKeyTarget("ArrowLeft", "en", 4, 10)).toBe(3);
  });

  it("goes to the first and last pages with Home and End, and ignores other keys", () => {
    expect(zoomKeyTarget("Home", "en", 4, 10)).toBe(1);
    expect(zoomKeyTarget("End", "ar", 4, 10)).toBe(10);
    expect(zoomKeyTarget("Enter", "en", 4, 10)).toBeNull();
    expect(zoomKeyTarget("ArrowUp", "ar", 4, 10)).toBeNull();
  });
});
