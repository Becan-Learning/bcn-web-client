import { beforeEach, describe, expect, it, vi } from "vitest";
import { BackendUnavailableError } from "@/lib/backend/backend-outage";
import CourseLayout from "./layout";

const backend = vi.hoisted(() => ({ course: vi.fn() }));
vi.mock("@/lib/courses/server", () => ({ getCourse: backend.course }));

const layout = () => CourseLayout({ children: "page", params: Promise.resolve({ locale: "ar", code: "math-101" }) });

beforeEach(() => vi.clearAllMocks());

describe("Course layout, the existence check that runs before the loading skeleton streams", () => {
  it("renders the page under the segment's messages for a course the backend knows", async () => {
    backend.course.mockResolvedValue({ ok: true, data: { id: "math-101" } });
    expect(await layout()).toMatchObject({ props: { scope: "[locale]/c/[code]", locale: "ar", children: "page" } });
    expect(backend.course).toHaveBeenCalledWith("math-101");
  });
  it.each([404, 403])("answers a real not-found when the backend refuses with %i", async (status) => {
    backend.course.mockResolvedValue({ ok: false, kind: "http", status });
    await expect(layout()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  });
  it.each([
    [{ ok: false, kind: "network" }],
    [{ ok: false, kind: "http", status: 502 }],
    [{ ok: false, kind: "invalid", status: 200 }],
  ])("throws to the error screen, not a 404, for %j", async (failure) => {
    backend.course.mockResolvedValue(failure);
    await expect(layout()).rejects.toBeInstanceOf(BackendUnavailableError);
  });
});
