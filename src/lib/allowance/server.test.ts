import { afterEach, expect, it, vi } from "vitest";
import { getAllowance } from "./server";

vi.mock("server-only", () => ({}));
const incoming = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ headers: incoming }));

const allowance = {
  unlimited: false,
  plan: { id: "free", name: { ar: "الباقة المجانية", en: "Free plan" }, scope: "free-chapter", courseId: null, termEndsOn: null },
  period: { start: "2026-10-01T00:00:00Z", end: "2026-10-31T00:00:00Z" },
  liveAnswers: { cap: 10, used: 3, granted: 0, left: 7, countShown: true, warnAt: 3, resetsAt: "2026-10-31T00:00:00Z" },
};

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); incoming.mockReset(); });

function mockFetch(response: Response) {
  incoming.mockResolvedValue(new Headers({ cookie: "session=student", "x-forwarded-for": "192.0.2.10", authorization: "private" }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const request = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", request);
  vi.stubEnv("BACKEND_URL", "https://backend.example.com/");
  return request;
}

it("reads the allowance without caching and forwards only student headers", async () => {
  const request = mockFetch(Response.json(allowance));
  expect(await getAllowance()).toEqual({ ok: true, data: allowance });
  const [url, init] = request.mock.calls[0];
  expect(url).toBe("https://backend.example.com/api/v1/me/allowance");
  expect(init.cache).toBe("no-store");
  expect(Object.fromEntries(init.headers)).toEqual({ cookie: "session=student", "x-forwarded-for": "192.0.2.10" });
  expect(init.next).toBeUndefined();
});

it("preserves backend error status and code with a logged failure", async () => {
  mockFetch(Response.json({ error: { message: "No", code: "FORBIDDEN" } }, { status: 403 }));
  expect(await getAllowance()).toEqual({ ok: false, kind: "http", status: 403, code: "FORBIDDEN" });
  expect(console.error).toHaveBeenCalled();
});

it("preserves a 401 without logging it as a failure: a stale cookie is an expected answer", async () => {
  mockFetch(Response.json({ error: { message: "Sign in", code: "UNAUTHORIZED" } }, { status: 401 }));
  expect(await getAllowance()).toEqual({ ok: false, kind: "http", status: 401, code: "UNAUTHORIZED" });
  expect(console.error).not.toHaveBeenCalled();
});

it.each([Response.json({ unexpected: true }), new Response("invalid JSON"), Response.json({ message: "Malformed error" }, { status: 500 })])("rejects malformed responses with a logged typed failure", async (response) => {
  mockFetch(response);
  expect(await getAllowance()).toEqual({ ok: false, kind: "invalid", status: response.status });
  expect(console.error).toHaveBeenCalled();
});

it("returns a logged network failure", async () => {
  const request = mockFetch(Response.json(allowance));
  request.mockRejectedValue(new Error("Unreachable"));
  expect(await getAllowance()).toEqual({ ok: false, kind: "network" });
  expect(console.error).toHaveBeenCalled();
});

it("keeps dynamic rendering signals outside network error handling", async () => {
  const request = mockFetch(Response.json(allowance));
  incoming.mockRejectedValue(new Error("Dynamic rendering signal"));
  await expect(getAllowance()).rejects.toThrow("Dynamic rendering signal");
  expect(request).not.toHaveBeenCalled();
});
