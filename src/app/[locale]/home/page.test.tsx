import type { ComponentProps, ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import type { Enrollment } from "@/lib/courses/schema";
import { BackendUnavailableError } from "@/lib/backend/backend-outage";
import HomePage from "./page";
import { HomeView } from "./home-view";

const backend = vi.hoisted(() => ({ enrollments: vi.fn(), account: vi.fn(), locale: "ar" as "ar" | "en" }));
vi.mock("@/lib/courses/server", () => ({ getEnrollments: backend.enrollments }));
vi.mock("@/lib/auth/session", () => ({ requireAccount: backend.account }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: "ar" | "en") => { backend.locale = locale; },
  getLocale: async () => backend.locale,
  getTranslations: async () => createTranslator({ locale: backend.locale, messages: backend.locale === "ar" ? ar : en, namespace: "Home" }),
}));
vi.mock("@/i18n/navigation", () => ({ Link: (props: ComponentProps<"a">) => <a {...props} /> }));
vi.mock("@/components/becan/kit", () => ({
  PageShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Copy: ({ children }: { children: ReactNode }) => <>{children}</>,
  PrimaryButton: (props: ComponentProps<"a">) => <a {...props} />,
  GhostButton: (props: ComponentProps<"a">) => <a {...props} />,
}));

const enrollment: Enrollment = {
  enrolledAt: "2026-10-01T00:00:00Z",
  course: {
    id: "math-101", code: "MATH 101", name: { ar: "الرياضيات", en: "Mathematics" },
    institution: { id: "university", name: { ar: "الجامعة", en: "University" } },
    icon: "blocks", tone: "lilac", chapterCount: 1, publishedChapterCount: 1,
  },
};
beforeEach(() => {
  vi.clearAllMocks();
  backend.account.mockResolvedValue({ user: { name: "Student" } });
  backend.enrollments.mockResolvedValue({ ok: true, data: [enrollment] });
});

async function render(locale: "ar" | "en" = "ar") {
  const page = await HomePage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({}) });
  const view = await HomeView(page.props);
  const stream = await renderToReadableStream(<NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">{view}</NextIntlClientProvider>);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/&#x27;/g, "'");
}

describe("Home course list", () => {
  it.each(["ar", "en"] as const)("lists the held courses with no usage notice in %s", async (locale) => {
    const html = await render(locale);
    expect(html).toContain(enrollment.course.name[locale]);
    expect(html).toContain('href="/c/math-101"');
    expect(html).not.toContain('href="/plans"');
    expect(html).not.toContain("wa.me");
    expect(html).not.toMatch(/[٠-٩]/);
  });

  it.each(["empty", "failed"])("keeps the %s course state", async (kind) => {
    backend.enrollments.mockResolvedValue(kind === "empty" ? { ok: true, data: [] } : { ok: false, kind: "network" });
    const html = await render();
    expect(html).toContain(kind === "empty" ? ar.Home.empty : ar.Home.loadError);
  });
});

describe("Home page reads", () => {
  const call = () => HomePage({ params: Promise.resolve({ locale: "ar" }), searchParams: Promise.resolve({}) });

  it("starts the Account and enrollments reads together instead of one after another", async () => {
    const pending = { account: Promise.withResolvers<unknown>(), enrollments: Promise.withResolvers<unknown>() };
    backend.account.mockReturnValue(pending.account.promise);
    backend.enrollments.mockReturnValue(pending.enrollments.promise);
    const page = call();
    await vi.waitFor(() => {
      expect(backend.account).toHaveBeenCalledOnce();
      expect(backend.enrollments).toHaveBeenCalledOnce();
    });
    pending.account.resolve({ user: { name: "Student" } });
    pending.enrollments.resolve({ ok: true, data: [enrollment] });
    expect((await page).props).toMatchObject({ name: "Student", enrollments: [enrollment] });
  });
  it("throws when the Account session cannot be read instead of sending a signed-in student to sign-in", async () => {
    backend.account.mockRejectedValue(new BackendUnavailableError({ kind: "network" }));
    await expect(call()).rejects.toBeInstanceOf(BackendUnavailableError);
  });
  it("lets the sign-in redirect win, with no unhandled rejection from the reads it abandoned", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const redirectError = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/sign-in;307;" });
      backend.account.mockRejectedValue(redirectError);
      backend.enrollments.mockRejectedValue(new Error("enrollments read broke"));
      await expect(call()).rejects.toBe(redirectError);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
  it("keeps the page's own load error for a failed enrollments read rather than an empty list", async () => {
    backend.enrollments.mockResolvedValue({ ok: false, kind: "http", status: 500 });
    expect((await call()).props).toMatchObject({ enrollments: null });
  });
});
