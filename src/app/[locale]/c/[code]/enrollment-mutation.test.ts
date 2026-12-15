import { afterEach, describe, expect, it, vi } from "vitest";
import { TIMEOUTS_MS } from "@/lib/session/timeouts";
import { removeEnrollment } from "./enrollment-mutation";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function mockResponse(response: Response) {
  const request = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", request);
  vi.spyOn(console, "error").mockImplementation(() => {});
  return request;
}

describe("Removing a course from the student's courses", () => {
  it("sends one DELETE and refreshes so the page reads the new state", async () => {
    const request = mockResponse(new Response(null, { status: 204 }));
    const refresh = vi.fn();
    await removeEnrollment("acct-101", refresh);
    expect(refresh).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith("/api/v1/me/enrollments/acct-101", { method: "DELETE", cache: "no-store", signal: expect.any(AbortSignal) });
  });
  it.each([
    [409, { error: { message: "Conflict", code: "OTHER_CONFLICT" } }],
    [200, {}],
    [500, { error: { message: "Down" } }],
  ] as const)("rejects status %i (%j)", async (status, body) => {
    mockResponse(Response.json(body, { status }));
    const refresh = vi.fn();
    await expect(removeEnrollment("acct-101", refresh)).rejects.toThrow("Removing the course failed");
    expect(refresh).not.toHaveBeenCalled();
  });
  it("rejects malformed JSON and a network error", async () => {
    const request = mockResponse(new Response("not JSON", { status: 409 }));
    await expect(removeEnrollment("acct-101", vi.fn())).rejects.toThrow();
    request.mockRejectedValue(new Error("Offline"));
    await expect(removeEnrollment("acct-101", vi.fn())).rejects.toThrow();
  });
  it("sends a signed-out student to sign-in instead of showing the generic error, even when the body is not the error envelope", async () => {
    mockResponse(new Response("<html>", { status: 401 }));
    const refresh = vi.fn();
    const signedOut = vi.fn();
    await expect(removeEnrollment("acct-101", refresh, signedOut)).resolves.toBeUndefined();
    expect(signedOut).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });
  it("fails with the generic error on a 401 when the caller gave no sign-in handler", async () => {
    mockResponse(Response.json({ error: { message: "Sign in", code: "UNAUTHORIZED" } }, { status: 401 }));
    await expect(removeEnrollment("acct-101", vi.fn())).rejects.toThrow("Removing the course failed");
  });
  it("ends a hung request in the error state once its limit passes", async () => {
    vi.useFakeTimers();
    try {
      const request = mockResponse(new Response(null, { status: 204 }));
      request.mockImplementation((_url: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      }));
      const refresh = vi.fn();
      const signedOut = vi.fn();
      const outcome = expect(removeEnrollment("acct-101", refresh, signedOut)).rejects.toThrow("Removing the course failed");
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
