import type { ComponentProps, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../../../messages/ar.json";
import en from "../../../../../../messages/en.json";
import type { Allowance } from "@/lib/allowance/schema";
import type { Course } from "@/lib/courses/schema";
import { SessionView } from "@/components/session/session-view";
import { redirect } from "@/i18n/navigation";
import { BackendUnavailableError } from "@/lib/backend/backend-outage";
import SessionPage from "./page";

const backend = vi.hoisted(() => ({ course: vi.fn(), allowance: vi.fn(), base: vi.fn(), account: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/courses/server", () => ({ getCourse: backend.course }));
vi.mock("@/lib/auth/session", () => ({ requireAccount: backend.account }));
vi.mock("@/lib/allowance/server", () => ({ getAllowance: backend.allowance }));
vi.mock("@/lib/session/content", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/session/content")>(), hasBaseContent: backend.base }));
vi.mock("next-intl/server", () => ({ setRequestLocale: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push: backend.push }),
  redirect: vi.fn(),
  Link: (props: ComponentProps<"a">) => <a {...props} />,
}));
vi.mock("@/components/session/session-view", () => ({
  SessionView: vi.fn(() => <div data-session-view="" />),
}));

const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };

const course: Course = {
  id: "math-101", code: "MATH 101", name: { ar: "الرياضيات", en: "Mathematics" },
  institution: { id: "university", name: { ar: "الجامعة", en: "University" } },
  icon: "blocks", tone: "lilac", chapterCount: 1, publishedChapterCount: 1,
  chapters: [{ number: 1, title: { ar: "الفصل الأول", en: "First chapter" }, minutes: 30, lessonCount: 1, published: true, free: true, availability: { Arabic: ["standard", "revision"] } }],
};
/* A Course whose Chapter 1 is the Free chapter and Chapter 2 is not */
const twoChapters: Course = {
  ...course,
  chapterCount: 2, publishedChapterCount: 2,
  chapters: [course.chapters[0], { ...course.chapters[0], number: 2, title: { ar: "الفصل الثاني", en: "Second chapter" }, free: false }],
};
const allowance: Allowance = {
  unlimited: false,
  plan: { id: "free", name: { ar: "مجانية", en: "Free" }, scope: "free-chapter", courseId: null, termEndsOn: null },
  period: { start: "2026-10-01T00:00:00Z", end: "2026-10-30T22:00:00Z" },
  liveAnswers: { cap: 10, used: 3, granted: 0, left: 7, countShown: true, warnAt: 3, resetsAt: "2026-10-31T00:00:00Z" },
};
const single = (courseId: string): Allowance => ({ ...allowance, plan: { ...allowance.plan, id: "single-course", scope: "one-course", courseId, termEndsOn: "2027-01-20" } });
const everything: Allowance = { ...allowance, plan: { ...allowance.plan, id: "all-courses", scope: "all-courses", termEndsOn: "2027-01-20" } };

beforeEach(() => {
  vi.clearAllMocks();
  backend.course.mockResolvedValue({ ok: true, data: course });
  backend.allowance.mockResolvedValue({ ok: true, data: allowance });
  backend.base.mockResolvedValue(true);
  backend.account.mockResolvedValue({ user: { id: "acc1" } });
});

async function render(locale: "ar" | "en" = "ar", n = "1") {
  const page = await SessionPage({ params: Promise.resolve({ locale, code: course.id, n }), searchParams: Promise.resolve({}) });
  return renderToStaticMarkup(<NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">{page}</NextIntlClientProvider>);
}

describe("Session page plan gate", () => {
  const call = (n = "1") => SessionPage({ params: Promise.resolve({ locale: "ar", code: course.id, n }), searchParams: Promise.resolve({}) });
  const unlimited = { ...allowance, unlimited: true };
  const withTwoChapters = () => backend.course.mockResolvedValue({ ok: true, data: twoChapters });

  it("opens the Free chapter for a Free student with one read of the Allowance and none of the Enrollments", async () => {
    withTwoChapters();
    expect(await render()).toContain("data-session-view");
    expect(redirect).not.toHaveBeenCalled();
    expect(backend.allowance).toHaveBeenCalledOnce();
  });
  it("passes the Free count's reset date to the screen, and none when the Allowance cannot be read or the Plan has no reset", async () => {
    withTwoChapters();
    await render();
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ liveAnswersResetsAt: "2026-10-31T00:00:00Z" });
    vi.mocked(SessionView).mockClear();
    backend.allowance.mockResolvedValue({ ok: true, data: { ...everything, liveAnswers: { ...everything.liveAnswers, resetsAt: null } } });
    await render();
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ liveAnswersResetsAt: null });
    vi.mocked(SessionView).mockClear();
    backend.allowance.mockResolvedValue({ ok: false, kind: "network" });
    await render();
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ liveAnswersResetsAt: null });
  });
  it("sends a Free student who opens a locked Chapter's link back to the course page", async () => {
    withTwoChapters();
    await call("2");
    expect(redirect).toHaveBeenCalledExactlyOnceWith({ locale: "ar", href: "/c/math-101" });
    expect(SessionView).not.toHaveBeenCalled();
  });
  it("opens every published Chapter of the Course a Single course Plan names, and locks the other Courses' paid Chapters", async () => {
    withTwoChapters();
    backend.allowance.mockResolvedValue({ ok: true, data: single("math-101") });
    expect(await render("ar", "2")).toContain("data-session-view");
    expect(redirect).not.toHaveBeenCalled();

    vi.mocked(SessionView).mockClear();
    backend.allowance.mockResolvedValue({ ok: true, data: single("another-course") });
    await call("2");
    expect(redirect).toHaveBeenCalledExactlyOnceWith({ locale: "ar", href: "/c/math-101" });
    expect(SessionView).not.toHaveBeenCalled();
  });
  it("opens every Chapter of every Course for an All courses student", async () => {
    withTwoChapters();
    backend.allowance.mockResolvedValue({ ok: true, data: everything });
    expect(await render("ar", "2")).toContain("data-session-view");
    expect(redirect).not.toHaveBeenCalled();
  });
  it("opens a locked Chapter for an unlimited account", async () => {
    withTwoChapters();
    backend.allowance.mockResolvedValue({ ok: true, data: unlimited });
    expect(await render("ar", "2")).toContain("data-session-view");
    expect(redirect).not.toHaveBeenCalled();
  });
  it.each(["network", "http", "invalid"])("leaves the refusal to the server after a %s allowance failure: the start screen opens", async (kind) => {
    withTwoChapters();
    backend.allowance.mockResolvedValue({ ok: false, kind });
    expect(await render("ar", "2")).toContain("data-session-view");
    expect(redirect).not.toHaveBeenCalled();
  });
  it("hands the session view no allowance of time", async () => {
    await render();
    expect(vi.mocked(SessionView).mock.calls[0][0]).not.toHaveProperty("minutesRemaining");
  });
  it("hands the session view the Account id, which keys the first-time tour", async () => {
    await render();
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ accountId: "acc1" });
  });
  it("redirects a locked Chapter ahead of the base content result", async () => {
    withTwoChapters();
    backend.base.mockResolvedValue(false);
    await call("2");
    expect(redirect).toHaveBeenCalledWith({ locale: "ar", href: "/c/math-101" });
  });
  it.each(["free", "unreadable"])("returns 404 for an unpublished chapter to a student (%s)", async (kind) => {
    const draft = { ...course, chapters: [{ ...course.chapters[0], published: false }] };
    backend.course.mockResolvedValue({ ok: true, data: draft });
    if (kind === "unreadable") backend.allowance.mockResolvedValue({ ok: false, kind: "network" });
    await expect(call()).rejects.toThrow();
    expect(SessionView).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
  it("opens an unpublished chapter for an unlimited account", async () => {
    const draft = { ...course, chapters: [{ ...course.chapters[0], published: false, free: false }] };
    backend.course.mockResolvedValue({ ok: true, data: draft });
    backend.allowance.mockResolvedValue({ ok: true, data: unlimited });
    expect(await render()).toContain("data-session-view");
    expect(redirect).not.toHaveBeenCalled();
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ courseSlug: "math-101", chapterNo: 1 });
  });
});

describe("Session page base content", () => {
  const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'");

  it.each(["ar", "en"] as const)("shows coming soon in %s, with no session view, when the chapter has no base content", async (locale) => {
    backend.base.mockResolvedValue(false);
    const html = await render(locale);
    const msgs = (locale === "ar" ? ar : en).Session;
    expect(text(html)).toContain(msgs.comingSoonTitle);
    expect(text(html)).toContain(course.chapters[0].title[locale]);
    expect(html).toContain('data-theme="dark" data-surface="session"');
    expect(html).toContain(msgs.backCourse);
    expect(html).not.toContain("data-session-view");
    expect(SessionView).not.toHaveBeenCalled();
  });

  it.each(["ar", "en"] as const)("shows coming soon in %s, and opens no session, when the Chapter has nothing available", async (locale) => {
    backend.course.mockResolvedValue({ ok: true, data: { ...course, chapters: [{ ...course.chapters[0], availability: {} }] } });
    const html = await render(locale);
    expect(text(html)).toContain((locale === "ar" ? ar : en).Session.comingSoonTitle);
    expect(html).not.toContain("data-session-view");
    expect(SessionView).not.toHaveBeenCalled();
  });

  it.each([
    [{ Arabic: ["standard", "revision"] }, ["Arabic"]],
    [{ English: ["standard"] }, ["English"]],
    [{ English: ["standard"], Arabic: ["detailed", "standard"] }, ["Arabic", "English"]],
  ])("hands the session view the languages of the Chapter's availability, Arabic first (%j)", async (availability, languages) => {
    backend.course.mockResolvedValue({ ok: true, data: { ...course, chapters: [{ ...course.chapters[0], availability }] } });
    await render();
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ languages });
  });

  it("looks for the Chapter's base content on the CDN of the Course and Chapter number", async () => {
    await render();
    expect(backend.base).toHaveBeenCalledWith("https://bcn-test.b-cdn.net", "math-101", 1);
  });

  it("hands the session view the same-origin JSON path and the direct media origin", async () => {
    await render();
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({
      origins: { json: "/cdn", media: "https://bcn-test.b-cdn.net" },
    });
  });

  it("lets the browser fetch JSON from the CDN directly when CONTENT_CDN_DIRECT is set", async () => {
    vi.stubEnv("CONTENT_CDN_DIRECT", "1");
    try {
      await render();
      expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({
        origins: { json: "https://bcn-test.b-cdn.net", media: "https://bcn-test.b-cdn.net" },
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("Session page when the backend cannot answer", () => {
  const call = (n = "1") => SessionPage({ params: Promise.resolve({ locale: "ar", code: course.id, n }), searchParams: Promise.resolve({}) });

  it("answers 404 when the backend says the course does not exist", async () => {
    backend.course.mockResolvedValue({ ok: false, kind: "http", status: 404, code: "COURSE_NOT_FOUND" });
    await expect(call()).rejects.toMatchObject(NOT_FOUND);
  });
  it("answers 404 for a chapter number the course does not have", async () => {
    await expect(call("9")).rejects.toMatchObject(NOT_FOUND);
  });
  it.each([
    [{ ok: false, kind: "network" }],
    [{ ok: false, kind: "http", status: 500, code: "INTERNAL" }],
    [{ ok: false, kind: "invalid", status: 200 }],
  ])("throws to the error screen, never a 404, when the course read fails (%j)", async (failure) => {
    backend.course.mockResolvedValue(failure);
    const error = await call().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BackendUnavailableError);
    expect(error).not.toMatchObject(NOT_FOUND);
    expect(redirect).not.toHaveBeenCalled();
  });
  it("throws, instead of sending a signed-in student to sign-in, when the Account session cannot be read", async () => {
    backend.account.mockRejectedValue(new BackendUnavailableError({ kind: "network" }));
    await expect(call()).rejects.toBeInstanceOf(BackendUnavailableError);
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("Session page reads", () => {
  const call = () => SessionPage({ params: Promise.resolve({ locale: "ar", code: course.id, n: "1" }), searchParams: Promise.resolve({}) });
  const redirectError = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/sign-in;307;" });

  it("starts the Account, course, allowance and base content reads before any of them answers", async () => {
    const pending = { account: Promise.withResolvers<unknown>(), course: Promise.withResolvers<unknown>(), allowance: Promise.withResolvers<unknown>(), base: Promise.withResolvers<boolean>() };
    backend.account.mockReturnValue(pending.account.promise);
    backend.course.mockReturnValue(pending.course.promise);
    backend.allowance.mockReturnValue(pending.allowance.promise);
    backend.base.mockReturnValue(pending.base.promise);
    const page = call();
    await vi.waitFor(() => {
      expect(backend.account).toHaveBeenCalledOnce();
      expect(backend.course).toHaveBeenCalledWith("math-101");
      expect(backend.allowance).toHaveBeenCalledOnce();
      expect(backend.base).toHaveBeenCalledWith("https://bcn-test.b-cdn.net", "math-101", 1);
    });
    pending.account.resolve({ user: { id: "acc1" } });
    pending.course.resolve({ ok: true, data: course });
    pending.allowance.resolve({ ok: true, data: allowance });
    pending.base.resolve(true);
    expect((await page as ReactElement).props).toMatchObject({ accountId: "acc1", courseSlug: "math-101" });
  });

  it("lets the sign-in redirect win over every other outcome, with no unhandled rejection from the reads it abandoned", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      backend.account.mockRejectedValue(redirectError);
      backend.course.mockRejectedValue(new Error("course read broke"));
      backend.allowance.mockRejectedValue(new Error("allowance read broke"));
      backend.base.mockRejectedValue(new Error("cdn check broke"));
      await expect(call()).rejects.toBe(redirectError);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
  it("keeps 404 for an unknown course ahead of an allowance outage and a failed base check, with no unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      backend.course.mockResolvedValue({ ok: false, kind: "http", status: 404 });
      backend.allowance.mockResolvedValue({ ok: false, kind: "network" });
      backend.base.mockRejectedValue(new Error("cdn check broke"));
      await expect(call()).rejects.toMatchObject(NOT_FOUND);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
  it("checks the base content again with the course's own id when the backend answers with a different one than the URL", async () => {
    const page = SessionPage({ params: Promise.resolve({ locale: "ar", code: "MATH-101", n: "1" }), searchParams: Promise.resolve({}) });
    expect((await page as ReactElement).props).toMatchObject({ courseSlug: "math-101" });
    expect(backend.base.mock.calls.map((c) => c[1])).toEqual(["math-101"]);
  });
  it.each(["../secret", "a/b", "x".repeat(81)])("never builds a CDN path from the URL segment %j before the backend vouches for it", async (code) => {
    backend.course.mockResolvedValue({ ok: false, kind: "http", status: 404 });
    await expect(SessionPage({ params: Promise.resolve({ locale: "ar", code, n: "1" }), searchParams: Promise.resolve({}) })).rejects.toMatchObject(NOT_FOUND);
    expect(backend.base).not.toHaveBeenCalled();
  });
});
