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
  Section: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  PrimaryButton: ({ href, ...props }: ComponentProps<"button"> & { href?: string }) => href
    ? <a href={href}>{props.children}</a> : <button {...props} />,
}));
vi.mock("@/components/becan/site-chrome", () => ({
  PageShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  SiteHeader: () => null,
}));

const course: Course = {
  id: "math-101", code: "MATH 101", name: { ar: "الرياضيات", en: "Mathematics" },
  institution: { id: "university", name: { ar: "الجامعة", en: "University" } },
  icon: "blocks", tone: "lilac", chapterCount: 2, publishedChapterCount: 1,
  chapters: [
    { number: 1, title: { ar: "الأول", en: "First" }, minutes: 30, lessonCount: 3, published: true, availability: { Arabic: ["standard", "revision"] } },
    { number: 2, title: { ar: "الثاني", en: "Second" }, minutes: 30, lessonCount: 3, published: false, availability: {} },
  ],
};
const held = { enrolledAt: "2026-10-01T00:00:00Z", course: { ...course, id: "acct-101", name: { ar: "المحاسبة", en: "Accounting" } } };
const allowance: Allowance = {
  unlimited: false,
  plan: { id: "free", name: { ar: "مجانية", en: "Free" } },
  period: { start: "2026-10-01T00:00:00Z", end: "2026-10-31T00:00:00Z" },
  limits: { sessions: 6, seconds: 3600, enrollments: 1, sessionSeconds: 1800, minStartSeconds: 180 },
  usage: { sessions: 4, seconds: 2280, enrollments: 1 },
};

beforeEach(() => {
  vi.clearAllMocks();
  backend.course.mockResolvedValue({ ok: true, data: course });
  backend.account.mockResolvedValue({ id: "student" });
  backend.cookie.mockResolvedValue(true);
  backend.enrollments.mockResolvedValue({ ok: true, data: [held] });
  backend.allowance.mockResolvedValue({ ok: true, data: allowance });
});
async function render(locale: "ar" | "en" = "ar", searchParams: Record<string, string | string[] | undefined> = {}) {
  const page = await CoursePage({ params: Promise.resolve({ locale, code: course.id }), searchParams: Promise.resolve(searchParams) });
  return renderToStaticMarkup(<NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="Asia/Riyadh">{page}</NextIntlClientProvider>);
}
function expectEnrollButtons(html: string, locale: "ar" | "en" = "ar") {
  const label = (locale === "ar" ? ar : en).Course.enroll;
  expect(html.match(new RegExp(`>${label}</button>`, "g"))).toHaveLength(2);
  expect(html).not.toContain('href="/c/acct-101"');
}

describe("Course page slot limit", () => {
  it.each(["ar", "en"] as const)("shows one quota block and a quiet link from published chapters in %s", async (locale) => {
    const html = await render(locale);
    expect(html.match(/href="\/c\/acct-101"/g)).toHaveLength(1);
    expect(html.match(/id="quota"/g)).toHaveLength(1);
    expect(html.match(/bg-tint-amber/g)).toHaveLength(1);
    expect(html.match(/href="#quota"/g)).toHaveLength(1);
    expect(html).toContain((locale === "ar" ? ar : en).Course.slotsFullHint);
    expect(html).toContain(held.course.name[locale]);
    expect(html).not.toContain(`>${(locale === "ar" ? ar : en).Course.enroll}</button>`);
    expect(html).not.toContain("/plans");
    expect(html.match(/<li[^>]*data-theme="dark"/g)).toHaveLength(2);
    expect(html).not.toMatch(/<h2/);
    const unpublished = html.match(/<li id="ch-2"[\s\S]*?<\/li>/)![0];
    expect(unpublished).toContain("opacity-45");
    expect(unpublished).not.toMatch(/<a |<button/);
  });
  it("shows the allowance limit even when it differs from the number of held courses", async () => {
    backend.allowance.mockResolvedValue({ ok: true, data: { ...allowance, limits: { ...allowance.limits, enrollments: 3 }, usage: { ...allowance.usage, enrollments: 3 } } });
    expect(await render("en")).toContain("Your usage limits allow 3 courses at a time");
  });

  it.each(["guest", "new", "enrolled"])("renders no interactive action in an unpublished chapter for %s", async (state) => {
    if (state === "guest") backend.account.mockResolvedValue(null);
    if (state === "new") backend.allowance.mockResolvedValue({ ok: false, kind: "network" });
    if (state === "enrolled") backend.enrollments.mockResolvedValue({ ok: true, data: [{ ...held, course }] });
    const html = await render();
    const unpublished = html.match(/<li id="ch-2"[\s\S]*?<\/li>/)![0];
    expect(unpublished).toContain(ar.Course.soon);
    expect(unpublished).not.toContain(ar.Course.unpublished);
    expect(unpublished).not.toMatch(/<a |<button/);
  });

  it("keeps the held course's own page enrolled", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [{ ...held, course }] });
    const html = await render();
    expect(html).toContain(ar.Course.unenroll);
    expect(html).toContain('href="/session/math-101/1"');
    expect(html).not.toContain(ar.Quota.slotsFull.release);
  });
  it("does not read student data for a guest", async () => {
    backend.account.mockResolvedValue(null);
    backend.cookie.mockResolvedValue(false);
    const html = await render();
    expect(html).toContain("/join?course=");
    expect(backend.enrollments).not.toHaveBeenCalled();
    expect(backend.allowance).not.toHaveBeenCalled();
  });
  it("shows the guest view, ignoring the student reads, when the cookie is stale", async () => {
    backend.account.mockResolvedValue(null);
    const html = await render();
    expect(html).toContain("/join?course=");
    expect(html).not.toContain(ar.Course.unenroll);
  });
  it.each(["network", "http", "invalid"])("keeps enrollment available after a %s allowance failure", async (kind) => {
    backend.allowance.mockResolvedValue({ ok: false, kind });
    expectEnrollButtons(await render());
  });
  it("keeps enrollment available with an unlimited slot allowance", async () => {
    backend.allowance.mockResolvedValue({ ok: true, data: { ...allowance, limits: { ...allowance.limits, enrollments: null } } });
    expectEnrollButtons(await render());
  });
  it("restores enrollment when fresh reads show that the held course was un-enrolled", async () => {
    expect(await render()).toContain('href="/c/acct-101"');
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    backend.allowance.mockResolvedValue({ ok: true, data: { ...allowance, usage: { ...allowance.usage, enrollments: 0 } } });
    expectEnrollButtons(await render());
    expect(backend.enrollments).toHaveBeenCalledTimes(2);
    expect(backend.allowance).toHaveBeenCalledTimes(2);
  });
  it("preserves the disabled enrollment error state when enrollment reads fail", async () => {
    backend.enrollments.mockResolvedValue({ ok: false, kind: "network" });
    const html = await render();
    expect(html).toContain(ar.Course.enrollmentLoadError);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>/);
    expect(html).not.toContain('href="/c/acct-101"');
  });
});

describe("Course page for an unlimited account", () => {
  beforeEach(() => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    backend.allowance.mockResolvedValue({ ok: true, data: { ...allowance, unlimited: true } });
  });
  it.each(["ar", "en"] as const)("lets a published chapter start without enrolling and shows no enroll or quota UI in %s", async (locale) => {
    const html = await render(locale);
    const messages = locale === "ar" ? ar : en;
    expect(html).toContain('href="/session/math-101/1"');
    expect(html).not.toContain(`>${messages.Course.enroll}<`);
    expect(html).not.toContain('id="quota"');
    expect(html).not.toContain(messages.Course.slotsFullHint);
    expect(html).not.toContain(messages.Course.unenroll);
  });
  it("starts a chapter even when the held courses fill every slot", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [held] });
    const html = await render();
    expect(html).toContain('href="/session/math-101/1"');
    expect(html).not.toContain('id="quota"');
  });
  it.each(["ar", "en"] as const)("links the unpublished chapter to its session with an unpublished label in %s", async (locale) => {
    const messages = locale === "ar" ? ar : en;
    const unpublished = (await render(locale)).match(/<li id="ch-2"[\s\S]*?<\/li>/)![0];
    expect(unpublished).toContain('href="/session/math-101/2"');
    expect(unpublished).toContain(messages.Course.unpublished);
    expect(unpublished).not.toContain(messages.Course.soon);
    expect(unpublished).not.toContain("opacity-45");
  });
  it("links the unpublished chapter for an unlimited account that is also enrolled", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [{ ...held, course }] });
    const html = await render();
    expect(html).toContain(ar.Course.unenroll);
    expect(html).toContain('href="/session/math-101/2"');
    expect(html).toContain(ar.Course.unpublished);
  });
  it("keeps the unpublished chapter inert when the allowance read fails", async () => {
    backend.allowance.mockResolvedValue({ ok: false, kind: "network" });
    const unpublished = (await render()).match(/<li id="ch-2"[\s\S]*?<\/li>/)![0];
    expect(unpublished).toContain(ar.Course.soon);
    expect(unpublished).not.toMatch(/<a |<button/);
  });
  it("leaves a student who is not enrolled with the enroll buttons and no start link", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    backend.allowance.mockResolvedValue({ ok: true, data: { ...allowance, usage: { ...allowance.usage, enrollments: 0 } } });
    const html = await render();
    expect(html).not.toContain('href="/session/math-101/1"');
    expect(html.match(new RegExp(`>${ar.Course.enroll}</button>`, "g"))).toHaveLength(2);
  });
});

describe("Course page when the usage limits are used up", () => {
  const enrolled = () => backend.enrollments.mockResolvedValue({ ok: true, data: [{ ...held, course }] });
  const usedUp = { ...allowance, usage: { ...allowance.usage, seconds: 3600 } };

  beforeEach(enrolled);

  it.each(["ar", "en"] as const)("shows the used-up usage block for an enrolled student who has used everything in %s", async (locale) => {
    backend.allowance.mockResolvedValue({ ok: true, data: usedUp });
    const label = (locale === "ar" ? ar : en).Quota.usedUp.limit;
    const html = (await render(locale)).replace(/&#x27;/g, "'");
    expect(html).toContain(label);
    expect(html).toContain("60");
    const msgs = (locale === "ar" ? ar : en).Quota.usedUp;
    expect(html).toContain(`href="/plans"`);
    expect(html).toContain(msgs.compare);
    expect(html).toContain(`href="https://wa.me/966501473370?text=${encodeURIComponent(msgs.whatsappMessage)}"`);
    expect(html).toContain('target="_blank" rel="noopener noreferrer"');
  });
  it.each(["network", "http", "invalid"])("adds nothing after a %s allowance read failure", async (kind) => {
    backend.allowance.mockResolvedValue({ ok: false, kind });
    expect(await render("ar")).not.toContain(ar.Quota.usedUp.limit);
  });
  it("shows no used-up block to a student who is not enrolled", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    backend.allowance.mockResolvedValue({ ok: true, data: { ...usedUp, usage: { ...usedUp.usage, enrollments: 0 } } });
    expect(await render("ar")).not.toContain(ar.Quota.usedUp.limit);
  });
  it("shows no used-up block for an unlimited account", async () => {
    backend.enrollments.mockResolvedValue({ ok: true, data: [] });
    backend.allowance.mockResolvedValue({ ok: true, data: { ...usedUp, unlimited: true } });
    expect(await render("ar")).not.toContain(ar.Quota.usedUp.limit);
  });
  it("renders no Arabic-Indic digits and no dark theme outside the chapter cards", async () => {
    backend.allowance.mockResolvedValue({ ok: true, data: usedUp });
    const html = await render("ar");
    expect(html).not.toMatch(/[٠-٩]/);
    expect(html.match(/data-theme="dark"/g)).toHaveLength(2);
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
