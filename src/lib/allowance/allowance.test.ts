import { describe, expect, it } from "vitest";
import { allowanceSchema, type Allowance } from "./schema";
import { chapterAccess } from "./rules";
import { planEndsAt } from "./format";

const free: Allowance = {
  unlimited: false,
  plan: { id: "free", name: { ar: "الباقة المجانية", en: "Free plan" }, scope: "free-chapter", courseId: null, termEndsOn: null },
  period: { start: "2026-10-01T00:00:00Z", end: "2026-10-31T00:00:00Z" },
  liveAnswers: { cap: 10, used: 3, granted: 0, left: 7, countShown: true, warnAt: 3, resetsAt: "2026-10-31T00:00:00Z" },
};
const single: Allowance = { ...free, plan: { ...free.plan, id: "single-course", scope: "one-course", courseId: "cs101", termEndsOn: "2027-01-20" } };
const all: Allowance = { ...free, plan: { ...free.plan, id: "all-courses", scope: "all-courses", termEndsOn: "2027-01-20" } };
const admin: Allowance = { ...free, unlimited: true };

const freeChapter = { published: true, free: true };
const paidChapter = { published: true, free: false };
const soon = { published: false, free: false };

describe("allowance backend contract", () => {
  it("parses the real contract and timezone offsets", () => {
    expect(allowanceSchema.parse(free)).toEqual(free);
    expect(allowanceSchema.parse(single)).toEqual(single);
    expect(allowanceSchema.safeParse({ ...free, period: { ...free.period, end: "2026-10-31T03:00:00+03:00" } }).success).toBe(true);
  });
  it("accepts an unlimited Live answer cap and a paid Plan's count, which has no reset", () => {
    const unlimited = { cap: null, used: 2, granted: 0, left: null, countShown: false, warnAt: 10, resetsAt: null };
    expect(allowanceSchema.parse({ ...free, liveAnswers: unlimited }).liveAnswers).toEqual(unlimited);
  });
  it.each([
    { unlimited: undefined },
    { unlimited: "yes" },
    { plan: { ...free.plan, id: "" } },
    { plan: { ...free.plan, name: { ar: "الباقة المجانية" } } },
    { plan: { ...free.plan, scope: "everything" } },
    { plan: { ...free.plan, courseId: undefined } },
    { plan: { ...free.plan, termEndsOn: "20 January" } },
    { period: { ...free.period, start: "yesterday" } },
    { liveAnswers: { ...free.liveAnswers, cap: -1 } },
    { liveAnswers: { ...free.liveAnswers, countShown: "yes" } },
    { liveAnswers: { ...free.liveAnswers, resetsAt: "tomorrow" } },
    { liveAnswers: { ...free.liveAnswers, granted: undefined } },
    { liveAnswers: { cap: 10 } },
    { liveAnswers: undefined },
  ])("rejects an invalid shape %#", (patch) => {
    expect(allowanceSchema.safeParse({ ...free, ...patch }).success).toBe(false);
  });
  it("rejects the old time-based shape", () => {
    expect(allowanceSchema.safeParse({
      unlimited: false,
      plan: { id: "free", name: free.plan.name },
      period: free.period,
      limits: { sessions: 6, seconds: 3600, enrollments: 1, sessionSeconds: 1800, minStartSeconds: 180 },
      usage: { sessions: 4, seconds: 2280, enrollments: 1 },
    }).success).toBe(false);
    expect(allowanceSchema.safeParse({ ...free, liveAnswers: undefined, limits: { liveAnswersPerSession: 10 } }).success).toBe(false);
  });
});

describe("chapterAccess", () => {
  it("a Free student opens the Free chapter only", () => {
    expect(chapterAccess({ allowance: free, courseId: "cs101", chapter: freeChapter })).toBe("open");
    expect(chapterAccess({ allowance: free, courseId: "cs101", chapter: paidChapter })).toBe("locked");
  });
  it("a Single course student opens every Chapter of their Course and only the Free chapter of others", () => {
    expect(chapterAccess({ allowance: single, courseId: "cs101", chapter: paidChapter })).toBe("open");
    expect(chapterAccess({ allowance: single, courseId: "cs101", chapter: freeChapter })).toBe("open");
    expect(chapterAccess({ allowance: single, courseId: "math2", chapter: paidChapter })).toBe("locked");
    expect(chapterAccess({ allowance: single, courseId: "math2", chapter: freeChapter })).toBe("open");
  });
  it("an All courses student has nothing locked", () => {
    expect(chapterAccess({ allowance: all, courseId: "anything", chapter: paidChapter })).toBe("open");
  });
  it("an unpublished Chapter is never started, except by the unlimited account", () => {
    for (const allowance of [free, single, all]) expect(chapterAccess({ allowance, courseId: "cs101", chapter: soon })).toBe("unpublished");
    expect(chapterAccess({ allowance: admin, courseId: "cs101", chapter: soon })).toBe("open");
    expect(chapterAccess({ allowance: admin, courseId: "cs101", chapter: paidChapter })).toBe("open");
  });
  it("leaves the refusal to the server when the Allowance could not be read", () => {
    expect(chapterAccess({ allowance: null, courseId: "cs101", chapter: paidChapter })).toBe("open");
    expect(chapterAccess({ allowance: null, courseId: "cs101", chapter: soon })).toBe("unpublished");
  });
});

describe("planEndsAt", () => {
  it("is the Term end day in Riyadh for a paid Plan and the end of the Period for Free", () => {
    expect(planEndsAt(single).toISOString()).toBe("2027-01-20T09:00:00.000Z");
    expect(planEndsAt(free).toISOString()).toBe("2026-10-31T00:00:00.000Z");
  });
});
