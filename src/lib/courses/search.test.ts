import { describe, expect, it } from "vitest";
import { arrangeCourses, fold, matchesCourse } from "./search";

const cs = { code: "CS 101", name: { ar: "مقدمة في علوم الحاسب", en: "Introduction to Computer Science" } };
const acc = { code: "ACCT201", name: { ar: "المحاسبة المالية", en: "Financial Accounting" } };

describe("matchesCourse", () => {
  it("matches everything for an empty or blank query", () => {
    expect(matchesCourse(cs, "")).toBe(true);
    expect(matchesCourse(cs, "   ")).toBe(true);
  });

  it("matches the name in either language, whatever the case", () => {
    expect(matchesCourse(cs, "computer")).toBe(true);
    expect(matchesCourse(cs, "COMPUTER sci")).toBe(true);
    expect(matchesCourse(cs, "الحاسب")).toBe(true);
    expect(matchesCourse(acc, "المحاسبة")).toBe(true);
    expect(matchesCourse(acc, "computer")).toBe(false);
  });

  it("matches the code with or without the space, in either direction", () => {
    expect(matchesCourse(cs, "CS 101")).toBe(true);
    expect(matchesCourse(cs, "cs101")).toBe(true);
    expect(matchesCourse(cs, "cs 101")).toBe(true);
    expect(matchesCourse(acc, "acct 201")).toBe(true);
    expect(matchesCourse(acc, "ACCT201")).toBe(true);
    expect(matchesCourse(acc, "cs101")).toBe(false);
  });

  it("matches a part of a code", () => {
    expect(matchesCourse(cs, "101")).toBe(true);
    expect(matchesCourse(cs, "cs1")).toBe(true);
  });

  it("lets the common Arabic spellings meet", () => {
    expect(matchesCourse({ code: "X1", name: { ar: "إدارة الأعمال", en: "Business" } }, "ادارة")).toBe(true);
    expect(matchesCourse({ code: "X2", name: { ar: "الرياضيات", en: "Math" } }, "الرياضيّات")).toBe(true);
    expect(matchesCourse({ code: "X3", name: { ar: "مقدمة", en: "Intro" } }, "مقدمه")).toBe(true);
    expect(matchesCourse({ code: "X4", name: { ar: "هندسة", en: "Eng" } }, "هندسه")).toBe(true);
  });

  it("does not match text that is nowhere in the Course", () => {
    expect(matchesCourse(cs, "chemistry")).toBe(false);
    expect(matchesCourse(cs, "ك")).toBe(false);
  });
});

describe("fold", () => {
  it("lowercases and drops Arabic vowel marks", () => {
    expect(fold("ABC")).toBe("abc");
    expect(fold("الرِّياضيات")).toBe(fold("الرياضيات"));
  });
});

describe("arrangeCourses", () => {
  const course = (id: string, code: string, en: string, institution: string) => ({ id, code, name: { ar: en, en }, institution: { id: institution } });
  const list = [
    course("a", "CS 101", "Intro to Computing", "ksu"),
    course("b", "MATH 101", "Calculus", "ksu"),
    course("c", "CS 201", "Data Structures", "kau"),
    course("d", "ACCT 101", "Accounting", "kau"),
  ];
  const ids = (courses: { id: string }[]) => courses.map((c) => c.id);

  it("puts the student's own Courses first and keeps the given order inside each group", () => {
    const { own, rest } = arrangeCourses(list, { query: "", institutionId: null, ownIds: new Set(["d", "b"]) });
    expect(ids(own)).toEqual(["b", "d"]);
    expect(ids(rest)).toEqual(["a", "c"]);
  });

  it("filters by university and by query together, in both groups", () => {
    const { own, rest } = arrangeCourses(list, { query: "101", institutionId: "kau", ownIds: new Set(["a", "d"]) });
    expect(ids(own)).toEqual(["d"]);
    expect(ids(rest)).toEqual([]);
  });

  it("finds a code typed without its space", () => {
    expect(ids(arrangeCourses(list, { query: "cs101", institutionId: null, ownIds: new Set() }).rest)).toEqual(["a"]);
  });

  it("is empty when nothing matches", () => {
    expect(arrangeCourses(list, { query: "zzz", institutionId: null, ownIds: new Set(["a"]) })).toEqual({ own: [], rest: [] });
  });
});
