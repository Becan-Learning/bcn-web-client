import { afterEach, describe, expect, it, vi } from "vitest";
import { BackendUnavailableError } from "@/lib/backend/backend-outage";
import { getAccount, getAccountFromHeaders, requestHasSessionCookie } from "./session";

vi.mock("server-only", () => ({}));
const incoming = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ headers: incoming }));
vi.mock("@/i18n/navigation", () => ({ redirect: vi.fn() }));

const now = "2026-12-01T00:00:00.000Z";
const body = {
  user: { id: "u1", name: "Sara", email: "s@example.com", emailVerified: true, image: null, createdAt: now, updatedAt: now, phoneNumber: "+966500000000", phoneNumberVerified: true, institutionId: "ksu", majorId: "cs", twoFactorEnabled: false },
  session: { id: "s1", userId: "u1", token: "t", expiresAt: now, createdAt: now, updatedAt: now },
};

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); incoming.mockReset(); });

function mockFetch(response: Response | Error) {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const request = response instanceof Error ? vi.fn().mockRejectedValue(response) : vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", request);
  vi.stubEnv("BACKEND_URL", "https://backend.example.com/");
  return request;
}

describe("getAccount", () => {
  it.each([null, "", "NEXT_LOCALE=en", "better-auth.session_data=abc"])("makes no backend call without a session cookie (%j)", async (cookie) => {
    incoming.mockResolvedValue(new Headers(cookie === null ? {} : { cookie }));
    const request = mockFetch(Response.json(body));
    expect(await getAccount()).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });
  it.each(["better-auth.session_token=abc", "__Secure-better-auth.session_token=abc"])("asks the backend once, forwarding the cookie, when there is one (%s)", async (cookie) => {
    incoming.mockResolvedValue(new Headers({ cookie }));
    const request = mockFetch(Response.json(body));
    const account = await getAccount();
    expect(account?.user.id).toBe("u1");
    expect(request).toHaveBeenCalledOnce();
    const [url, init] = request.mock.calls[0];
    expect(url).toBe("https://backend.example.com/api/auth/get-session");
    expect(init).toMatchObject({ cache: "no-store" });
    expect(new Headers(init.headers).get("cookie")).toBe(cookie);
  });
  it("forwards the student's address with the cookie, so get-session is not rate limited as one shared client", async () => {
    incoming.mockResolvedValue(new Headers({ cookie: "better-auth.session_token=abc", "x-forwarded-for": "203.0.113.7", "x-forwarded-host": "becan.example", origin: "https://becan.example" }));
    const request = mockFetch(Response.json(body));
    await getAccount();
    const sent = new Headers(request.mock.calls[0][1].headers);
    expect(sent.get("x-forwarded-for")).toBe("203.0.113.7");
    expect(sent.get("cookie")).toBe("better-auth.session_token=abc");
    expect([...sent.keys()].sort()).toEqual(["cookie", "x-forwarded-for"]);
  });
  it("sends no address header when the request arrived without one", async () => {
    incoming.mockResolvedValue(new Headers({ cookie: "better-auth.session_token=abc" }));
    const request = mockFetch(Response.json(body));
    await getAccount();
    expect(new Headers(request.mock.calls[0][1].headers).has("x-forwarded-for")).toBe(false);
  });
  it("keeps request-reading signals outside the network error handling", async () => {
    incoming.mockRejectedValue(new Error("Dynamic rendering signal"));
    const request = mockFetch(Response.json(body));
    await expect(getAccount()).rejects.toThrow("Dynamic rendering signal");
    expect(request).not.toHaveBeenCalled();
  });
});

describe("requestHasSessionCookie", () => {
  it("reads the same cookie check without calling the backend", async () => {
    const request = mockFetch(Response.json(body));
    incoming.mockResolvedValue(new Headers({ cookie: "better-auth.session_token=abc" }));
    expect(await requestHasSessionCookie()).toBe(true);
    incoming.mockResolvedValue(new Headers());
    expect(await requestHasSessionCookie()).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });
});

describe("getAccountFromHeaders", () => {
  const cookie = new Headers({ cookie: "better-auth.session_token=abc", "x-forwarded-for": "203.0.113.7" });
  it("returns null for the backend's explicit 'no session' answers", async () => {
    mockFetch(Response.json(null));
    expect(await getAccountFromHeaders(cookie)).toBeNull();
    mockFetch(Response.json({ message: "Unauthorized" }, { status: 401 }));
    expect(await getAccountFromHeaders(cookie)).toBeNull();
  });
  it("treats a rate-limit 429 as an outage, never as 'signed out', and says so in the error", async () => {
    mockFetch(Response.json({ message: "Too many requests. Please try again later." }, { status: 429 }));
    await expect(getAccountFromHeaders(cookie)).rejects.toMatchObject({ failure: { kind: "http", status: 429 } });
  });
  it.each([
    ["a 500", () => new Response("down", { status: 500 })],
    ["a 502", () => new Response("bad gateway", { status: 502 })],
    ["a 404 from a misrouted proxy", () => new Response("not found", { status: 404 })],
    ["a body that is not JSON", () => new Response("<html>", { status: 200 })],
    ["a body that is not an Account session", () => Response.json({ user: { id: "u1" } })],
    ["a network failure", () => new Error("Unreachable")],
  ])("throws BackendUnavailableError, not 'signed out', for %s", async (_, make) => {
    mockFetch(make());
    await expect(getAccountFromHeaders(cookie)).rejects.toBeInstanceOf(BackendUnavailableError);
    expect(console.error).toHaveBeenCalled();
  });
});
