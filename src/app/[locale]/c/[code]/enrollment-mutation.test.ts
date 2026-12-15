import { afterEach, describe, expect, it, vi } from "vitest";
import { TIMEOUTS_MS } from "@/lib/session/timeouts";
import { mutateEnrollment } from "./enrollment-mutation";

const enrollment = {
  enrolledAt: "2026-10-01T00:00:00Z",
  course: {
    id: "acct-101", code: "ACCT 101", name: { ar: "المحاسبة", en: "Accounting" },
    institution: { id: "university", name: { ar: "الجامعة", en: "University" } },
    icon: "book", tone: "purple", chapterCount: 3, publishedChapterCount: 2,
  },
};
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function mockResponse(response: Response) {
  const request = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", request);
  vi.spyOn(console, "error").mockImplementation(() => {});
  return request;
}

describe("Enrollment mutations", () => {
  it("refreshes after a full-slot race without triggering the generic error path", async () => {
    const request = mockResponse(Response.json({ error: { message: "Slots full", code: "ENROLLMENT_LIMIT_REACHED" } }, { status: 409 }));
    const refresh = vi.fn();
    await expect(mutateEnrollment("acct-101", "PUT", refresh)).resolves.toBeUndefined();
    expect(refresh).toHaveBeenCalledOnce();
    expect(console.error).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith("/api/v1/me/enrollments/acct-101", { method: "PUT", cache: "no-store", signal: expect.any(AbortSignal) });
  });
  it.each([200, 201])("accepts an enrolled course with status %i and refreshes", async (status) => {
    mockResponse(Response.json(enrollment, { status }));
    const refresh = vi.fn();
    await mutateEnrollment("acct-101", "PUT", refresh);
    expect(refresh).toHaveBeenCalledOnce();
  });
  it("refreshes after un-enrolling so subsequent pages can read the freed slot", async () => {
    mockResponse(new Response(null, { status: 204 }));
    const refresh = vi.fn();
    await mutateEnrollment("acct-101", "DELETE", refresh);
    expect(refresh).toHaveBeenCalledOnce();
  });
  it.each([
    ["PUT", 409, { error: { message: "Conflict", code: "OTHER_CONFLICT" } }],
    ["PUT", 403, { error: { message: "Forbidden", code: "ENROLLMENT_LIMIT_REACHED" } }],
    ["DELETE", 409, { error: { message: "Conflict", code: "ENROLLMENT_LIMIT_REACHED" } }],
    ["PUT", 409, { error: { code: "ENROLLMENT_LIMIT_REACHED" } }],
    ["PUT", 409, { error: { message: "Conflict" } }],
    ["PUT", 200, { ...enrollment, course: { ...enrollment.course, id: "another-course" } }],
    ["PUT", 200, {}],
    ["DELETE", 200, {}],
    ["PUT", 202, enrollment],
  ] as const)("rejects %s %i outside the exact race contract (%j)", async (method, status, body) => {
    mockResponse(Response.json(body, { status }));
    const refresh = vi.fn();
    await expect(mutateEnrollment("acct-101", method, refresh)).rejects.toThrow();
    expect(refresh).not.toHaveBeenCalled();
  });
  it("rejects malformed JSON", async () => {
    mockResponse(new Response("not JSON", { status: 409 }));
    const refresh = vi.fn();
    await expect(mutateEnrollment("acct-101", "PUT", refresh)).rejects.toThrow();
    expect(refresh).not.toHaveBeenCalled();
  });
  it("preserves the network error path", async () => {
    const request = mockResponse(Response.json(enrollment));
    request.mockRejectedValue(new Error("Offline"));
    const refresh = vi.fn();
    await expect(mutateEnrollment("acct-101", "PUT", refresh)).rejects.toThrow();
    expect(refresh).not.toHaveBeenCalled();
  });
  it("sends a signed-out student to sign-in instead of showing the generic error", async () => {
    mockResponse(Response.json({ error: { message: "Sign in", code: "UNAUTHORIZED" } }, { status: 401 }));
    const refresh = vi.fn();
    const signedOut = vi.fn();
    await expect(mutateEnrollment("acct-101", "PUT", refresh, signedOut)).resolves.toBeUndefined();
    expect(signedOut).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });
  it("does the same for a 401 on un-enrolling, even when the body is not the error envelope", async () => {
    mockResponse(new Response("<html>", { status: 401 }));
    const signedOut = vi.fn();
    await mutateEnrollment("acct-101", "DELETE", vi.fn(), signedOut);
    expect(signedOut).toHaveBeenCalledOnce();
  });
  it("fails with the generic error on a 401 when the caller gave no sign-in handler", async () => {
    mockResponse(Response.json({ error: { message: "Sign in", code: "UNAUTHORIZED" } }, { status: 401 }));
    await expect(mutateEnrollment("acct-101", "PUT", vi.fn())).rejects.toThrow("Enrollment request failed");
  });
  it.each(["PUT", "DELETE"] as const)("ends a hung %s in the error state once its limit passes", async (method) => {
    vi.useFakeTimers();
    try {
      const request = mockResponse(Response.json(enrollment));
      request.mockImplementation((_url: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      }));
      const refresh = vi.fn();
      const signedOut = vi.fn();
      const outcome = expect(mutateEnrollment("acct-101", method, refresh, signedOut)).rejects.toThrow("Enrollment request failed");
      await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.enrollmentWrite - 1);
      expect(request.mock.calls[0][1].signal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await outcome;
      expect(refresh).not.toHaveBeenCalled();
      expect(signedOut).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
