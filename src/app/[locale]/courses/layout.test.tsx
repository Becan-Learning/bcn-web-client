import { beforeEach, describe, expect, it, vi } from "vitest";
import { BackendUnavailableError } from "@/lib/backend/backend-outage";
import CoursesLayout from "./layout";

const backend = vi.hoisted(() => ({ courses: vi.fn() }));
vi.mock("@/lib/courses/server", () => ({ getCourses: backend.courses }));

const layout = () => CoursesLayout({ children: "page", params: Promise.resolve({ locale: "ar" }) });

beforeEach(() => vi.clearAllMocks());

describe("Courses layout, the status check that runs before the loading skeleton streams", () => {
  it("renders the page under the segment's messages when the catalog can be read", async () => {
    backend.courses.mockResolvedValue({ ok: true, data: [] });
    expect(await layout()).toMatchObject({ props: { scope: "[locale]/courses", locale: "ar", children: "page" } });
  });
  it.each([
    [{ ok: false, kind: "network" }],
    [{ ok: false, kind: "http", status: 500 }],
    [{ ok: false, kind: "http", status: 403 }],
    [{ ok: false, kind: "invalid", status: 200 }],
  ])("throws to the error screen for %j, never an empty list", async (failure) => {
    backend.courses.mockResolvedValue(failure);
    await expect(layout()).rejects.toBeInstanceOf(BackendUnavailableError);
  });
});
