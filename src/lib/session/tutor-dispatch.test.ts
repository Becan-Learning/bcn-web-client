import { describe, expect, it, vi } from "vitest";
import { callTutor } from "./tutor-dispatch";

const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
const error = (status: number, code: string) => reply(status, { error: { message: "x", code } });

describe("callTutor", () => {
  it("posts to the Session's tutor endpoint with no body and returns the room token", async () => {
    const fetchImpl = reply(200, { token: "jwt", serverUrl: "wss://lk.example.com" });
    expect(await callTutor("s 1", fetchImpl)).toEqual({ kind: "ok", token: "jwt", serverUrl: "wss://lk.example.com" });
    expect(fetchImpl).toHaveBeenCalledWith("/api/v1/sessions/s%201/tutor", expect.objectContaining({
      method: "POST",
      cache: "no-store",
    }));
    /* The session's language and Paces are kept by the server when it opens: no body and no content-type header */
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init).not.toHaveProperty("body");
    expect(init.headers).toBeUndefined();
  });

  it("tells a closed Session (409 SESSION_CLOSED, or 404) from an expired sign-in and from a failed dispatch", async () => {
    expect(await callTutor("s", error(409, "SESSION_CLOSED"))).toEqual({ kind: "closed" });
    expect(await callTutor("s", error(404, "SESSION_NOT_FOUND"))).toEqual({ kind: "closed" });
    expect(await callTutor("s", error(401, "UNAUTHORIZED"))).toEqual({ kind: "signed-out" });
    expect(await callTutor("s", error(502, "TUTOR_DISPATCH_FAILED"))).toEqual({ kind: "failed" });
  });

  it("fails on a network error or a reply that is not a token", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await callTutor("s", vi.fn(async () => { throw new Error("offline"); }))).toEqual({ kind: "failed" });
    expect(await callTutor("s", reply(200, { token: "" }))).toEqual({ kind: "failed" });
  });
});
