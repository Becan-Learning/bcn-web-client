import type { ComponentProps, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../../../messages/ar.json";
import en from "../../../../../../messages/en.json";
import type { Allowance } from "@/lib/allowance/schema";
import type { Course } from "@/lib/courses/schema";
import { SessionView } from "@/components/session/session-view";
import { RemainingMinutes } from "@/components/session/remaining-minutes";
import { redirect } from "@/i18n/navigation";
import { BackendUnavailableError } from "@/lib/backend/backend-outage";
import SessionPage from "./page";

const backend = vi.hoisted(() => ({ course: vi.fn(), enrollments: vi.fn(), allowance: vi.fn(), base: vi.fn(), account: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/courses/server", () => ({ getCourse: backend.course, getEnrollments: backend.enrollments }));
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
  SessionView: vi.fn(({ minutesRemaining }: { minutesRemaining: number | null }) => (
    <div data-session-view="">{minutesRemaining !== null ? <RemainingMinutes count={minutesRemaining} /> : null}</div>
  )),
}));

const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };

const course: Course = {
  id: "math-101", code: "MATH 101", name: { ar: "الرياضيات", en: "Mathematics" },
  institution: { id: "university", name: { ar: "الجامعة", en: "University" } },
  icon: "blocks", tone: "lilac", chapterCount: 1, publishedChapterCount: 1,
  chapters: [{ number: 1, title: { ar: "الفصل الأول", en: "First chapter" }, minutes: 30, lessonCount: 1, published: true, availability: { Arabic: ["standard", "revision"] } }],
};
const allowance: Allowance = {
  unlimited: false,
  plan: { id: "free", name: { ar: "مجانية", en: "Free" } },
  period: { start: "2026-10-01T00:00:00Z", end: "2026-10-30T22:00:00Z" },
  limits: { sessions: 6, seconds: 3600, enrollments: 1, sessionSeconds: 1800, minStartSeconds: 180 },
  usage: { sessions: 4, seconds: 2280, enrollments: 1 },
};

beforeEach(() => {
  vi.clearAllMocks();
  backend.course.mockResolvedValue({ ok: true, data: course });
  backend.enrollments.mockResolvedValue({ ok: true, data: [{ course }] });
  backend.allowance.mockResolvedValue({ ok: true, data: allowance });
  backend.base.mockResolvedValue(true);
  backend.account.mockResolvedValue({ user: { id: "acc1" } });
});

async function render(locale: "ar" | "en" = "ar") {
  const page = await SessionPage({ params: Promise.resolve({ locale, code: course.id, n: "1" }), searchParams: Promise.resolve({}) });
  return renderToStaticMarkup(<NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">{page}</NextIntlClientProvider>);
}

describe("Session page allowance gate", () => {
  it.each(["ar", "en"] as const)("blocks exhausted sessions or minutes in %s without opening a Session", async (locale) => {
    for (const [sessions, seconds] of [[6, 2281], [4, 3421], [4, 3600]]) {
      backend.allowance.mockResolvedValue({ ok: true, data: { ...allowance, usage: { ...allowance.usage, sessions, seconds } } });
      const html = await render(locale);
      const text = html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'");
      expect(text).toContain(locale === "ar"
        ? "تقدر تبدأ حصتك الجاية في 31 أكتوبر 2026"
        : "You can start your next session on October 31, 2026");
      expect(text).toContain(course.chapters[0].title[locale]);
      expect(text).toContain(course.name[locale]);
      expect(text).toContain(locale === "ar" ? "31 أكتوبر 2026" : "October 31, 2026");
      expect(text).toContain(String(Math.ceil(seconds / 60)));
      expect(html).toContain('data-theme="dark" data-surface="session"');
      expect(html).toContain((locale === "ar" ? ar : en).Session.backCourse);
      const main = html.match(/<main\b[^>]*>.*?<\/main>/)![0];
      expect(main).toContain("bg-surface");
      expect(main).toContain("hover:bg-surface-2");
      expect(main).not.toContain("hover:bg-panel");
      expect(html).not.toContain("data-session-view");
      const msgs = (locale === "ar" ? ar : en).Quota.usedUp;
      expect(html).toContain('href="/plans"');
      expect(html).toContain(msgs.compare);
      expect(html).toContain(`href="https://wa.me/966501473370?text=${encodeURIComponent(msgs.whatsappMessage).replace(/'/g, "&#x27;")}"`);
      expect(html).toContain('target="_blank" rel="noopener noreferrer"');
      expect(html).toContain(msgs.whatsapp);
      /* One amber button in the session: "Compare plans", while "Back to the course" and WhatsApp are outlined */
      expect(html.match(/bg-pressable/g)).toHaveLength(1);
      expect(html).not.toMatch(/SAR|ريال/);
      expect(SessionView).not.toHaveBeenCalled();
    }
  });

  it.each(["ar", "en"] as const)("passes the real rounded nearly-out count to the pre-start intro in %s", async (locale) => {
    backend.allowance.mockResolvedValue({ ok: true, data: { ...allowance, usage: { ...allowance.usage, seconds: 2761 } } });
    const html = await render(locale);
    expect(html).toContain(locale === "ar" ? "باقي لك 13 دقيقةً في دورة الاستخدام هذي" : "You have 13 minutes left in this usage period");
    expect(html).toContain("text-ink-2");
    expect(html).not.toMatch(/amber|pressable|[٠-٩]/);
    expect(backend.base).toHaveBeenCalledOnce();
  });

  it.each(["network", "http", "invalid"])("keeps today's start screen after a %s allowance failure", async (kind) => {
    backend.allowance.mockResolvedValue({ ok: false, kind });
    const html = await render();
    expect(html).toContain("data-session-view");
    expect(html).not.toContain(ar.Quota.usedUp.limit);
    expect(html).not.toContain("باقي لك");
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ minutesRemaining: null });
  });

  it("hands the session view the Account id, which keys the first-time tour", async () => {
    await render();
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ accountId: "acc1" });
  });

  it("keeps starting available without a zero-minute notice when the remaining seconds round down", async () => {
    backend.allowance.mockResolvedValue({ ok: true, data: {
      ...allowance, limits: { ...allowance.limits, minStartSeconds: null }, usage: { ...allowance.usage, seconds: 3599 },
    } });
    const html = await render();
    expect(html).toContain("data-session-view");
    expect(html).not.toContain("باقي لك");
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ minutesRemaining: null });
  });

  it.each(["ample", "unlimited"])("keeps the %s allowance start screen unchanged", async (kind) => {
    if (kind === "unlimited") backend.allowance.mockResolvedValue({ ok: true, data: { ...allowance, limits: { ...allowance.limits, seconds: null, sessions: null } } });
    expect(await render()).toContain("data-session-view");
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ minutesRemaining: null });
  });

  it("uses a fresh allowance on the next server render after a refused open", async () => {
    expect(await render()).toContain("data-session-view");
    vi.mocked(SessionView).mockClear();
    backend.allowance.mockResolvedValue({ ok: true, data: { ...allowance, usage: { ...allowance.usage, sessions: 6 } } });
    expect(await render()).toContain("تقدر تبدأ حصتك الجاية في 31 أكتوبر 2026");
    expect(SessionView).not.toHaveBeenCalled();
    expect(backend.allowance).toHaveBeenCalledTimes(2);
  });
});

describe("Session page start gates", () => {
  const unlimited = { ...allowance, unlimited: true };
  const spent = { ...allowance, usage: { ...allowance.usage, seconds: 3600 } };
  const call = () => SessionPage({ params: Promise.resolve({ locale: "ar", code: course.id, n: "1" }), searchParams: Promise.resolve({}) });

  it("redirects a student who is not enrolled to the Course page", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    await call();
    expect(redirect).toHaveBeenCalledWith({ locale: "ar", href: "/c/math-101" });
    expect(SessionView).not.toHaveBeenCalled();
  });
  it.each([
    [{ ok: false, kind: "network" }],
    [{ ok: false, kind: "http", status: 500, code: "INTERNAL" }],
    [{ ok: false, kind: "http", status: 429 }],
    [{ ok: false, kind: "invalid", status: 200 }],
  ])("throws to the error screen, without redirecting an enrolled student out, when enrollments cannot be read (%j)", async (failure) => {
    backend.enrollments.mockResolvedValue(failure);
    await expect(call()).rejects.toBeInstanceOf(BackendUnavailableError);
    expect(redirect).not.toHaveBeenCalled();
    expect(SessionView).not.toHaveBeenCalled();
  });
  it("still treats a plain backend refusal of the enrollments read as not enrolled", async () => {
    backend.enrollments.mockResolvedValue({ ok: false, kind: "http", status: 403, code: "FORBIDDEN" });
    await call();
    expect(redirect).toHaveBeenCalledWith({ locale: "ar", href: "/c/math-101" });
  });
  it("redirects a student who is both not enrolled and used up", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    backend.allowance.mockResolvedValue({ ok: true, data: spent });
    await call();
    expect(redirect).toHaveBeenCalledOnce();
  });
  it("opens the session for an unlimited account that is not enrolled", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    backend.allowance.mockResolvedValue({ ok: true, data: unlimited });
    expect(await render()).toContain("data-session-view");
    expect(redirect).not.toHaveBeenCalled();
    expect(vi.mocked(SessionView).mock.calls[0][0]).toMatchObject({ minutesRemaining: null });
  });
  it("opens the session for an unlimited account whose usage is used up", async () => {
    backend.allowance.mockResolvedValue({ ok: true, data: { ...unlimited, usage: spent.usage } });
    const html = await render();
    expect(html).toContain("data-session-view");
    expect(html).not.toContain(ar.Quota.usedUp.limit);
  });
  it.each([true, false])("returns 404 for an unpublished chapter to a student (enrolled: %s)", async (enrolled) => {
    const draft = { ...course, chapters: [{ ...course.chapters[0], published: false }] };
    backend.course.mockResolvedValue({ ok: true, data: draft });
    backend.enrollments.mockResolvedValue({ ok: true, data: enrolled ? [{ course: draft }] : [] });
    await expect(call()).rejects.toThrow();
    expect(SessionView).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
  it("returns 404 for an unpublished chapter when the allowance cannot be read", async () => {
    backend.course.mockResolvedValue({ ok: true, data: { ...course, chapters: [{ ...course.chapters[0], published: false }] } });
    backend.allowance.mockResolvedValue({ ok: false, kind: "network" });
    await expect(call()).rejects.toThrow();
    expect(SessionView).not.toHaveBeenCalled();
  });
  it.each([true, false])("opens an unpublished chapter for an unlimited account (enrolled: %s)", async (enrolled) => {
    const draft = { ...course, chapters: [{ ...course.chapters[0], published: false }] };
    backend.course.mockResolvedValue({ ok: true, data: draft });
    backend.enrollments.mockResolvedValue({ ok: true, data: enrolled ? [{ course: draft }] : [] });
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

  it("does not open the session for a student who is not enrolled, whatever the early base content check found", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    await SessionPage({ params: Promise.resolve({ locale: "ar", code: course.id, n: "1" }), searchParams: Promise.resolve({}) });
    expect(SessionView).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledOnce();
  });
});

describe("Remaining minutes copy", () => {
  it.each([
    [0, "0 دقيقة"], [1, "دقيقة واحدة"], [2, "دقيقتين"], [3, "3 دقائق"], [11, "11 دقيقةً"], [14, "14 دقيقةً"],
  ])("uses Arabic plurals for %i", (count, words) => {
    const html = renderToStaticMarkup(<NextIntlClientProvider locale="ar" messages={ar} timeZone="UTC"><RemainingMinutes count={count as number} /></NextIntlClientProvider>);
    expect(html).toContain(`باقي لك ${words} في دورة الاستخدام هذي`);
    expect(html).not.toMatch(/[٠-٩]/);
  });
  it.each([0, 1, 2, 14])("uses English plurals for %i", (count) => {
    const html = renderToStaticMarkup(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC"><RemainingMinutes count={count} /></NextIntlClientProvider>);
    expect(html).toContain(`You have ${count} ${count === 1 ? "minute" : "minutes"} left in this usage period`);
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

  it("starts the Account, course, enrollments, allowance and base content reads before any of them answers", async () => {
    const pending = { account: Promise.withResolvers<unknown>(), course: Promise.withResolvers<unknown>(), enrollments: Promise.withResolvers<unknown>(), allowance: Promise.withResolvers<unknown>(), base: Promise.withResolvers<boolean>() };
    backend.account.mockReturnValue(pending.account.promise);
    backend.course.mockReturnValue(pending.course.promise);
    backend.enrollments.mockReturnValue(pending.enrollments.promise);
    backend.allowance.mockReturnValue(pending.allowance.promise);
    backend.base.mockReturnValue(pending.base.promise);
    const page = call();
    await vi.waitFor(() => {
      expect(backend.account).toHaveBeenCalledOnce();
      expect(backend.course).toHaveBeenCalledWith("math-101");
      expect(backend.enrollments).toHaveBeenCalledOnce();
      expect(backend.allowance).toHaveBeenCalledOnce();
      expect(backend.base).toHaveBeenCalledWith("https://bcn-test.b-cdn.net", "math-101", 1);
    });
    pending.account.resolve({ user: { id: "acc1" } });
    pending.course.resolve({ ok: true, data: course });
    pending.enrollments.resolve({ ok: true, data: [{ course }] });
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
      backend.enrollments.mockRejectedValue(new Error("enrollments read broke"));
      backend.allowance.mockRejectedValue(new Error("allowance read broke"));
      backend.base.mockRejectedValue(new Error("cdn check broke"));
      await expect(call()).rejects.toBe(redirectError);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
  it("keeps 404 for an unknown course ahead of an enrollments outage and a failed base check, with no unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      backend.course.mockResolvedValue({ ok: false, kind: "http", status: 404 });
      backend.enrollments.mockResolvedValue({ ok: false, kind: "network" });
      backend.base.mockRejectedValue(new Error("cdn check broke"));
      await expect(call()).rejects.toMatchObject(NOT_FOUND);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
  it.each(["ar", "en"] as const)("shows the used-up screen, not coming soon, when the allowance is used up and the early check found no base content in %s", async (locale) => {
    backend.allowance.mockResolvedValue({ ok: true, data: { ...allowance, usage: { ...allowance.usage, sessions: 6 } } });
    backend.base.mockResolvedValue(false);
    const html = await render(locale);
    const messages = locale === "ar" ? ar : en;
    const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'");
    expect(text(html)).toContain(locale === "ar" ? "تقدر تبدأ حصتك الجاية في 31 أكتوبر 2026" : "You can start your next session on October 31, 2026");
    expect(text(html)).not.toContain(messages.Session.comingSoonTitle);
    expect(html).not.toContain("data-session-view");
  });
  it("keeps the not-enrolled redirect ahead of the base content result", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    backend.base.mockResolvedValue(false);
    await call();
    expect(redirect).toHaveBeenCalledWith({ locale: "ar", href: "/c/math-101" });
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
