import { describe, expect, it } from "vitest";
import {
  DEFAULT_SLIDE_RATIO,
  centerDelta,
  currentSlide,
  isWithin,
  slideMark,
  slideFileUrl,
  shownSlide,
  slideRatio,
  explainTarget,
  slideStrip,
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

describe("currentSlide", () => {
  const base = { numPages: 10 };

  it("follows the tutor and defaults to slide 1", () => {
    expect(currentSlide({ ...base, picked: null, agentPage: 4 })).toEqual({
      page: 4, tutorPage: 4, pickedActive: false,
    });
    expect(currentSlide({ ...base, picked: null, agentPage: null })).toEqual({
      page: 1, tutorPage: null, pickedActive: false,
    });
  });

  it("keeps the student's pick until the tutor asks for another slide", () => {
    const picked = { page: 7, agentPage: 4 };
    expect(currentSlide({ ...base, picked, agentPage: 4 })).toEqual({
      page: 7, tutorPage: 4, pickedActive: true,
    });
    expect(currentSlide({ ...base, picked, agentPage: 5 })).toEqual({
      page: 5, tutorPage: 5, pickedActive: false,
    });
  });

  it("clamps to the document", () => {
    expect(currentSlide({ ...base, picked: null, agentPage: 99 }).page).toBe(10);
    expect(currentSlide({ ...base, picked: null, agentPage: 0 }).tutorPage).toBe(1);
  });
});

describe("slideMark", () => {
  it("marks only the tutor's slide as now", () => {
    const cur = currentSlide({ numPages: 5, picked: null, agentPage: 3 });
    expect([1, 2, 3, 4, 5].map((p) => slideMark(p, cur))).toEqual([
      "other", "other", "now", "other", "other",
    ]);
  });

  it("keeps now on the tutor's slide and marks the student's pick apart from it", () => {
    const cur = currentSlide({ numPages: 5, picked: { page: 5, agentPage: 3 }, agentPage: 3 });
    expect([1, 2, 3, 4, 5].map((p) => slideMark(p, cur))).toEqual([
      "other", "other", "now", "other", "picked",
    ]);
  });

  it("is simply now when the student picks the tutor's own slide", () => {
    const cur = currentSlide({ numPages: 5, picked: { page: 3, agentPage: 3 }, agentPage: 3 });
    expect([1, 2, 3].map((p) => slideMark(p, cur))).toEqual(["other", "other", "now"]);
  });

  it("starts on slide 1 without a now tag before the tutor scrolls", () => {
    const cur = currentSlide({ numPages: 5, picked: null, agentPage: null });
    expect([1, 2].map((p) => slideMark(p, cur))).toEqual(["start", "other"]);
    const pickedEarly = currentSlide({ numPages: 5, picked: { page: 2, agentPage: null }, agentPage: null });
    expect([1, 2].map((p) => slideMark(p, pickedEarly))).toEqual(["other", "picked"]);
  });
});

describe("centering", () => {
  it("returns how far to scroll to centre an item", () => {
    expect(centerDelta(0, 400, 500, 100)).toBe(350);
    expect(centerDelta(100, 400, 0, 100)).toBe(-250);
    expect(centerDelta(0, 400, 150, 100)).toBe(0);
  });

  it("detects an item fully inside the container", () => {
    expect(isWithin(0, 400, 100, 200)).toBe(true);
    expect(isWithin(0, 400, 300, 200)).toBe(false);
    expect(isWithin(0, 400, -10, 100)).toBe(false);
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

describe("slideStrip: the thumbnails under the slide on show", () => {
  const at = (agentPage: number | null, numPages = 20, picked: number | null = null) =>
    currentSlide({ picked: picked === null ? null : { page: picked, agentPage }, agentPage, numPages });

  it("lists the Topic's other pages, headed by the Topic, and says where the slide on show sits among them", () => {
    expect(slideStrip({ current: at(3), topicPages: [2, 3, 5], numPages: 20 })).toEqual({ pages: [2, 5], from: "topic", inTopic: { number: 2, total: 3 } });
  });

  it("keeps the tutor's page in the strip when the student picked another one", () => {
    expect(slideStrip({ current: at(3, 20, 9), topicPages: [2, 3, 5], numPages: 20 })).toEqual({ pages: [2, 3, 5], from: "topic", inTopic: null });
  });

  it("drops the Topic's pages outside the file, and does not bound them before the file's length is known", () => {
    expect(slideStrip({ current: at(3), topicPages: [0, 2, 25], numPages: 20 }).pages).toEqual([2]);
    expect(slideStrip({ current: at(3), topicPages: [2, 25], numPages: 0 }).pages).toEqual([2, 25]);
  });

  it("lists the pages after the one on show, up to eight and within the file, when the Topic has none of its own left", () => {
    expect(slideStrip({ current: at(3), topicPages: [], numPages: 20 })).toEqual({ pages: [4, 5, 6, 7, 8, 9, 10, 11], from: "next", inTopic: null });
    expect(slideStrip({ current: at(18), topicPages: [18], numPages: 20 })).toEqual({ pages: [19, 20], from: "next", inTopic: { number: 1, total: 1 } });
    expect(slideStrip({ current: at(3), topicPages: [], numPages: 0 }).pages).toEqual([]);
  });
});

describe("zoomKeyTarget: the keys of the enlarged slide", () => {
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
