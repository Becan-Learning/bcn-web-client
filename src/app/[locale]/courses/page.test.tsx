import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BackendUnavailableError } from "@/lib/backend/backend-outage";
import type { CourseSummary } from "@/lib/courses/schema";
import CoursesPage from "./page";

const backend = vi.hoisted(() => ({ courses: vi.fn(), institutions: vi.fn(), account: vi.fn() }));
vi.mock("@/lib/courses/server", () => ({ getCourses: backend.courses }));
vi.mock("@/lib/courses/catalog", () => ({ getInstitutions: backend.institutions }));
vi.mock("@/lib/auth/session", () => ({ getAccount: backend.account }));
vi.mock("next-intl/server", () => ({ setRequestLocale: vi.fn() }));
vi.mock("@/components/becan/site-chrome", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>, SiteHeader: () => null }));
vi.mock("./finder", () => ({
  Finder: ({ courses, institutionId }: { courses: CourseSummary[]; institutionId?: string }) => <div data-finder data-count={courses.length} data-institution={institutionId ?? ""} />,
}));

const course = { id: "math-101" } as CourseSummary;
const call = () => CoursesPage({ params: Promise.resolve({ locale: "ar" }), searchParams: Promise.resolve({}) });
const render = async () => renderToStaticMarkup(await call());

beforeEach(() => {
  vi.clearAllMocks();
  backend.courses.mockResolvedValue({ ok: true, data: [course] });
  backend.institutions.mockResolvedValue([]);
  backend.account.mockResolvedValue({ user: { institutionId: "ksu" } });
});

describe("Courses page when the backend cannot answer", () => {
  it("lists the catalog and preselects the student's university", async () => {
    expect(await render()).toContain('data-count="1" data-institution="ksu"');
  });
  it.each([
    [{ ok: false, kind: "network" }],
    [{ ok: false, kind: "http", status: 503 }],
    [{ ok: false, kind: "http", status: 403 }],
    [{ ok: false, kind: "invalid", status: 200 }],
  ])("throws to the error screen instead of listing nothing for %j", async (failure) => {
    backend.courses.mockResolvedValue(failure);
    await expect(call()).rejects.toBeInstanceOf(BackendUnavailableError);
  });
  it("keeps the catalog, unfiltered, when only the Account session cannot be read", async () => {
    backend.account.mockRejectedValue(new BackendUnavailableError({ kind: "network" }));
    expect(await render()).toContain('data-count="1" data-institution=""');
  });
  it("does not swallow an unrelated Account failure", async () => {
    backend.account.mockRejectedValue(new Error("dynamic rendering signal"));
    await expect(call()).rejects.toThrow("dynamic rendering signal");
  });
});
