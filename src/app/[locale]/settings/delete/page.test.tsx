import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createFormatter, createTranslator } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../../messages/ar.json";
import type { Allowance } from "@/lib/allowance/schema";
import { viewSingle } from "@/lib/plans/plan-fixtures.test-helper";
import type { PlanView } from "@/lib/plans/view";
import DeletePage from "./page";

const backend = vi.hoisted(() => ({ allowance: vi.fn(), plans: vi.fn(), account: vi.fn() }));
vi.mock("@/lib/plans/server", () => ({ getPlans: backend.plans }));
vi.mock("@/lib/allowance/server", () => ({ getAllowance: backend.allowance }));
vi.mock("@/lib/auth/session", () => ({ requireAccount: backend.account }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async () => createTranslator({ locale: "ar", messages: ar, namespace: "Settings.Delete" }),
  getFormatter: async ({ locale }: { locale: "ar" | "en" }) => createFormatter({ locale, timeZone: "UTC" }),
}));
vi.mock("../shell", () => ({
  SettingsShell: ({ title, children }: { title: string; children: ReactNode }) => <main><h1>{title}</h1>{children}</main>,
  SettingsCard: ({ title, children }: { title?: string; children: ReactNode }) => <section>{title ? <h2>{title}</h2> : null}{children}</section>,
}));
vi.mock("./delete-form", () => ({
  DeleteForm: (props: { activeUntil: string | null }) => <div data-delete-form={props.activeUntil ?? ""} />,
}));

const lite: PlanView = { ...viewSingle, id: "lite", name: { ar: "باقة لايت", en: "Lite plan" }, price: 90 };
const allowance: Allowance = {
  unlimited: false,
  plan: { id: "lite", name: lite.name, scope: "one-course", courseId: "math-101", termEndsOn: "2026-12-31" },
  period: { start: "2026-10-01T00:00:00Z", end: "2026-10-31T00:00:00Z" },
  liveAnswers: { cap: 100, used: 3, granted: 0, left: 97, countShown: false, warnAt: 10, resetsAt: null },
};
const props = () => ({ params: Promise.resolve({ locale: "ar" as const }), searchParams: Promise.resolve({}) });

beforeEach(() => {
  vi.clearAllMocks();
  backend.account.mockResolvedValue({ user: { name: "Student" } });
  backend.allowance.mockResolvedValue({ ok: true, data: allowance });
  backend.plans.mockResolvedValue({ ok: true, plans: [lite] });
});

describe("Delete account page reads", () => {
  it("warns about the paid subscription only for a paid Plan", async () => {
    expect(renderToStaticMarkup(await DeletePage(props()))).toMatch(/data-delete-form="[^"]*2026[^"]*"/);
    backend.plans.mockResolvedValue({ ok: true, plans: [{ ...lite, price: 0 }] });
    expect(renderToStaticMarkup(await DeletePage(props()))).toContain('data-delete-form=""');
  });
  it("lets the sign-in redirect win, with no unhandled rejection from the reads it abandoned", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const redirectError = new Error("Redirect to sign in");
      backend.account.mockRejectedValueOnce(redirectError);
      backend.allowance.mockRejectedValueOnce(new Error("allowance read broke"));
      await expect(DeletePage(props())).rejects.toBe(redirectError);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
  it("starts the Account, allowance and plans reads together instead of one after another", async () => {
    const pending = { account: Promise.withResolvers<unknown>(), allowance: Promise.withResolvers<unknown>(), plans: Promise.withResolvers<unknown>() };
    backend.account.mockReturnValue(pending.account.promise);
    backend.allowance.mockReturnValue(pending.allowance.promise);
    backend.plans.mockReturnValue(pending.plans.promise);
    const page = DeletePage(props());
    await vi.waitFor(() => {
      expect(backend.account).toHaveBeenCalledOnce();
      expect(backend.allowance).toHaveBeenCalledOnce();
      expect(backend.plans).toHaveBeenCalledOnce();
    });
    pending.account.resolve({ user: { name: "Student" } });
    pending.allowance.resolve({ ok: true, data: allowance });
    pending.plans.resolve({ ok: true, plans: [lite] });
    expect(renderToStaticMarkup(await page)).toContain("data-delete-form");
  });
});
