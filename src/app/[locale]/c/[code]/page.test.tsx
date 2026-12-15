import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../../messages/ar.json";
import en from "../../../../../messages/en.json";
import type { Course } from "@/lib/courses/schema";
import type { Allowance } from "@/lib/allowance/schema";
import { BackendUnavailableError } from "@/lib/backend/backend-outage";
import CoursePage from "./page";

const backend = vi.hoisted(() => ({ course: vi.fn(), account: vi.fn(), cookie: vi.fn(), enrollments: vi.fn(), allowance: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/courses/server", () => ({ getCourse: backend.course, getEnrollments: backend.enrollments }));
vi.mock("@/lib/auth/session", () => ({ getAccount: backend.account, requestHasSessionCookie: backend.cookie }));
vi.mock("@/lib/allowance/server", () => ({ getAllowance: backend.allowance }));
vi.mock("next-intl/server", () => ({ setRequestLocale: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({
  Link: (props: ComponentProps<"a">) => <a {...props} />,
  useRouter: () => ({ refresh: backend.refresh, replace: vi.fn() }),
  usePathname: () => "/c/math-101",
}));
vi.mock("@/components/becan/kit", () => ({
  PageShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  Section: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  SiteHeader: () => null,
  PrimaryButton: ({ href, ...props }: ComponentProps<"button"> & { href?: string }) => href
    ? <a href={href}>{props.children}</a> : <button {...props} />,
}));

const course: Course = {
  id: "math-101", code: "MATH 101", name: { ar: "الرياضيات", en: "Mathematics" },
  institution: { id: "university", name: { ar: "الجامعة", en: "University" } },
  icon: "blocks", tone: "lilac", chapterCount: 3, publishedChapterCount: 2,
  chapters: [
    { number: 1, title: { ar: "الأول", en: "First" }, minutes: 30, lessonCount: 3, published: true, free: true, availability: { Arabic: ["standard", "revision"] } },
    { number: 2, title: { ar: "الثاني", en: "Second" }, minutes: 30, lessonCount: 3, published: true, free: false, availability: { Arabic: ["standard"] } },
    { number: 3, title: { ar: "الثالث", en: "Third" }, minutes: 30, lessonCount: 3, published: false, free: false, availability: {} },
  ],
};
const held = { enrolledAt: "2026-10-01T00:00:00Z", course };
const freePlan: Allowance = {
  unlimited: false,
  plan: { id: "free", name: { ar: "مجانية", en: "Free" }, scope: "free-chapter", courseId: null, termEndsOn: null },
  period: { start: "2026-10-01T00:00:00Z", end: "2026-10-31T00:00:00Z" },
  liveAnswers: { cap: 10, used: 3, granted: 0, left: 7, countShown: true, warnAt: 3, resetsAt: "2026-10-31T00:00:00Z" },
};
const singlePlan = (courseId: string): Allowance => ({ ...freePlan, plan: { ...freePlan.plan, id: "single-course", scope: "one-course", courseId, termEndsOn: "2027-01-20" } });
const allPlan: Allowance = { ...freePlan, plan: { ...freePlan.plan, id: "all-courses", scope: "all-courses", termEndsOn: "2027-01-20" } };

beforeEach(() => {
  vi.clearAllMocks();
  backend.course.mockResolvedValue({ ok: true, data: course });
  backend.account.mockResolvedValue({ id: "student" });
  backend.cookie.mockResolvedValue(true);
  backend.enrollments.mockResolvedValue({ ok: true, data: [] });
  backend.allowance.mockResolvedValue({ ok: true, data: freePlan });
});
async function render(locale: "ar" | "en" = "ar", searchParams: Record<string, string | string[] | undefined> = {}) {
  const page = await CoursePage({ params: Promise.resolve({ locale, code: course.id }), searchParams: Promise.resolve(searchParams) });
  return renderToStaticMarkup(<NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="Asia/Riyadh">{page}</NextIntlClientProvider>);
}
const card = (html: string, n: number) => html.match(new RegExp(`<li id="ch-${n}"[\\s\\S]*?</li>`))![0];
const PLANS_LINK = 'href="/plans?course=math-101"';

describe("Course page chapters follow the Plan", () => {
  it.each(["ar", "en"] as const)("shows a Free student one free, startable Chapter and the others locked, with no enroll step, in %s", async (locale) => {
    const messages = locale === "ar" ? ar : en;
    const html = await render(locale);
    expect(card(html, 1)).toContain(messages.Course.free);
    expect(card(html, 1)).toContain('href="/session/math-101/1"');
    expect(card(html, 1)).toContain(messages.Course.start);
    expect(card(html, 2)).not.toContain(messages.Course.free);
    expect(card(html, 2)).toContain(PLANS_LINK);
    expect(card(html, 2)).toContain(messages.Course.unlock);
    expect(card(html, 2)).not.toContain("/session/");
    expect(html.match(new RegExp(`>${messages.Course.free}<`, "g"))).toHaveLength(1);
    expect(html).not.toMatch(/<button(?![^>]*role="tab")/);
  });
  it("lands a locked Chapter's button on the plans page with the Course carried in the URL", async () => {
    expect(card(await render(), 2)).toContain('href="/plans?course=math-101"');
  });
  it("keeps an unpublished Chapter «قريبًا» with no action", async () => {
    const html = card(await render(), 3);
    expect(html).toContain(ar.Course.soon);
    expect(html).not.toMatch(/<a |<button/);
    expect(html).toContain("opacity-45");
  });
  it("opens every published Chapter of the Course a Single course Plan names", async () => {
    backend.allowance.mockResolvedValue({ ok: true, data: singlePlan("math-101") });
    const html = await render();
    for (const n of [1, 2]) expect(card(html, n)).toContain(`href="/session/math-101/${n}"`);
    expect(html).not.toContain("/plans");
    expect(card(html, 3)).not.toMatch(/<a /);
  });
  it("locks another Course's non-free Chapters for a Single course student, and keeps its Free chapter open", async () => {
    backend.allowance.mockResolvedValue({ ok: true, data: singlePlan("another-course") });
    const html = await render();
    expect(card(html, 1)).toContain('href="/session/math-101/1"');
    expect(card(html, 2)).toContain(PLANS_LINK);
  });
  it("locks nothing for an All courses student", async () => {
    backend.allowance.mockResolvedValue({ ok: true, data: allPlan });
    const html = await render();
    expect(html).not.toContain("/plans");
    for (const n of [1, 2]) expect(card(html, n)).toContain(`href="/session/math-101/${n}"`);
  });
  it.each(["network", "http", "invalid"])("leaves the refusal to the server after a %s allowance failure: published Chapters start", async (kind) => {
    backend.allowance.mockResolvedValue({ ok: false, kind });
    const html = await render();
    for (const n of [1, 2]) expect(card(html, n)).toContain(`href="/session/math-101/${n}"`);
    expect(card(html, 3)).not.toMatch(/<a /);
  });
  it("renders no Arabic-Indic digits, no usage block and the two dark cards plus the third", async () => {
    const html = await render();
    expect(html).not.toMatch(/[٠-٩]/);
    expect(html).not.toContain('id="quota"');
    expect(html.match(/<li[^>]*data-theme="dark"/g)).toHaveLength(3);
    expect(html).not.toMatch(/<h2/);
  });
});

describe("Course page for a guest", () => {
  beforeEach(() => {
    backend.account.mockResolvedValue(null);
    backend.cookie.mockResolvedValue(false);
  });
  it.each(["ar", "en"] as const)("marks the Free chapter and sends every published Chapter to sign-up, returning here, in %s", async (locale) => {
    const messages = locale === "ar" ? ar : en;
    const html = await render(locale);
    expect(card(html, 1)).toContain(messages.Course.free);
    for (const n of [1, 2]) {
      expect(card(html, n)).toContain("/join?course=");
      expect(card(html, n)).toContain(encodeURIComponent("/c/math-101"));
      expect(card(html, n)).toContain(messages.Course.joinToStart);
      expect(card(html, n)).not.toContain("/session/");
    }
    expect(card(html, 3)).not.toMatch(/<a |<button/);
    expect(html).not.toContain("/plans");
  });
  it("reads no student data", async () => {
    await render();
    expect(backend.enrollments).not.toHaveBeenCalled();
    expect(backend.allowance).not.toHaveBeenCalled();
  });
  it("shows the guest view, ignoring the student reads, when the cookie is stale", async () => {
    backend.cookie.mockResolvedValue(true);
    const html = await render();
    expect(html).toContain("/join?course=");
    expect(html).not.toContain(ar.Course.unenroll);
    expect(html).not.toContain("/plans");
  });
});

describe("Course page: holding the Course", () => {
  it.each(["ar", "en"] as const)("offers no enroll button and no slot block to a student who does not hold the Course in %s", async (locale) => {
    const html = await render(locale);
    const messages = locale === "ar" ? ar : en;
    expect(html).not.toContain(messages.Course.unenroll);
    expect(html).not.toMatch(/<button(?![^>]*role="tab")/);
  });
  it.each(["ar", "en"] as const)("lets a student who holds the Course remove it from their courses in %s", async (locale) => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [held] });
    const html = await render(locale);
    expect(html).toContain(`>${(locale === "ar" ? ar : en).Course.unenroll}</button>`);
    expect(html).not.toMatch(/<button[^>]*>[^<]*(سجّل|Enroll)/);
  });
  it("shows no remove button when the enrollments cannot be read, and the chapters still follow the Plan", async () => {
    backend.enrollments.mockResolvedValue({ ok: false, kind: "network" });
    const html = await render();
    expect(html).not.toContain(ar.Course.unenroll);
    expect(card(html, 1)).toContain('href="/session/math-101/1"');
  });
  it("reads the held courses again each time", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [held] });
    expect(await render()).toContain(ar.Course.unenroll);
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    expect(await render()).not.toContain(ar.Course.unenroll);
    expect(backend.enrollments).toHaveBeenCalledTimes(2);
  });
});

describe("Course page for an unlimited account", () => {
  beforeEach(() => {
    backend.allowance.mockResolvedValue({ ok: true, data: { ...freePlan, unlimited: true } });
  });
  it("starts every published Chapter and shows no lock", async () => {
    const html = await render();
    for (const n of [1, 2]) expect(card(html, n)).toContain(`href="/session/math-101/${n}"`);
    expect(html).not.toContain("/plans");
  });
  it.each(["ar", "en"] as const)("links the unpublished Chapter to its session with an unpublished label in %s", async (locale) => {
    const messages = locale === "ar" ? ar : en;
    const unpublished = card(await render(locale), 3);
    expect(unpublished).toContain('href="/session/math-101/3"');
    expect(unpublished).toContain(messages.Course.unpublished);
    expect(unpublished).not.toContain(messages.Course.soon);
    expect(unpublished).not.toContain("opacity-45");
  });
  it("keeps the unpublished Chapter inert when the allowance read fails", async () => {
    backend.allowance.mockResolvedValue({ ok: false, kind: "network" });
    const unpublished = card(await render(), 3);
    expect(unpublished).toContain(ar.Course.soon);
    expect(unpublished).not.toMatch(/<a |<button/);
  });
});

const call = () => CoursePage({ params: Promise.resolve({ locale: "ar", code: course.id }), searchParams: Promise.resolve({}) });
const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };

describe("Course page when the backend cannot answer", () => {
  it("answers 404 only when the backend says the course does not exist", async () => {
    backend.course.mockResolvedValue({ ok: false, kind: "http", status: 404, code: "COURSE_NOT_FOUND" });
    await expect(call()).rejects.toMatchObject(NOT_FOUND);
  });
  it.each([
    [{ ok: false, kind: "network" }],
    [{ ok: false, kind: "http", status: 500, code: "INTERNAL" }],
    [{ ok: false, kind: "http", status: 503 }],
    [{ ok: false, kind: "invalid", status: 200 }],
  ])("throws to the error screen, never a 404, for %j", async (failure) => {
    backend.course.mockResolvedValue(failure);
    const error = await call().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BackendUnavailableError);
    expect(error).not.toMatchObject(NOT_FOUND);
  });
  it("throws when the Account session cannot be read instead of showing a signed-in student the guest view", async () => {
    backend.account.mockRejectedValue(new BackendUnavailableError({ kind: "network" }));
    await expect(call()).rejects.toBeInstanceOf(BackendUnavailableError);
  });
  it("shows the error screen, not the guest view, when get-session is rate limited (429)", async () => {
    backend.account.mockRejectedValue(new BackendUnavailableError({ kind: "http", status: 429 }));
    const error = await call().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BackendUnavailableError);
    expect(error).toMatchObject({ failure: { status: 429 } });
  });
  it("keeps 404 for an unknown course ahead of an Account outage, without an unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      backend.course.mockResolvedValue({ ok: false, kind: "http", status: 404 });
      backend.account.mockRejectedValue(new BackendUnavailableError({ kind: "network" }));
      await expect(call()).rejects.toMatchObject(NOT_FOUND);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
});

describe("Course page read order", () => {
  it("starts the course, Account and student reads together instead of one after another", async () => {
    const pending = { course: Promise.withResolvers<unknown>(), account: Promise.withResolvers<unknown>() };
    backend.course.mockReturnValue(pending.course.promise);
    backend.account.mockReturnValue(pending.account.promise);
    const page = call();
    await vi.waitFor(() => {
      expect(backend.course).toHaveBeenCalledOnce();
      expect(backend.account).toHaveBeenCalledOnce();
      expect(backend.enrollments).toHaveBeenCalledOnce();
      expect(backend.allowance).toHaveBeenCalledOnce();
    });
    pending.course.resolve({ ok: true, data: course });
    pending.account.resolve({ id: "student" });
    await page;
  });
  it("starts no student read for a request without a session cookie", async () => {
    backend.cookie.mockResolvedValue(false);
    backend.account.mockResolvedValue(null);
    await call();
    expect(backend.enrollments).not.toHaveBeenCalled();
    expect(backend.allowance).not.toHaveBeenCalled();
  });
});
