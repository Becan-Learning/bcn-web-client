import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createBackendClient } from "./client";
import { TIMEOUTS_MS } from "@/lib/session/timeouts";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const schema = z.object({ n: z.number() });
const fetching = (response: Response | Error) => (response instanceof Error ? vi.fn().mockRejectedValue(response) : vi.fn().mockResolvedValue(response));
const hang = () => vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
  init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
}));

describe("the backend client", () => {
  it("returns the parsed data and the status of a success, calling the base URL plus the path", async () => {
    const fetchImpl = fetching(Response.json({ n: 1 }, { status: 201 }));
    const client = createBackendClient({ baseUrl: "https://backend.example.com", fetchImpl });
    expect(await client.request("/api/v1/x", schema, { method: "PUT", cache: "no-store" })).toEqual({ ok: true, data: { n: 1 }, status: 201 });
    expect(fetchImpl).toHaveBeenCalledWith("https://backend.example.com/api/v1/x", { method: "PUT", cache: "no-store" });
  });

  it("sends the injected credentials, and none when none were given", async () => {
    const withCredentials = fetching(Response.json({ n: 1 }));
    await createBackendClient({ baseUrl: "", credentials: "include", fetchImpl: withCredentials }).request("/p", schema);
    expect(withCredentials).toHaveBeenCalledWith("/p", { credentials: "include" });
    const without = fetching(Response.json({ n: 1 }));
    await createBackendClient({ baseUrl: "", fetchImpl: without }).request("/p", schema);
    expect(without).toHaveBeenCalledWith("/p", {});
  });

  it("uses the global fetch of the moment of the call when no fetch was given", async () => {
    const request = fetching(Response.json({ n: 1 }));
    vi.stubGlobal("fetch", request);
    expect((await createBackendClient({ baseUrl: "" }).request("/p", schema)).ok).toBe(true);
    expect(request).toHaveBeenCalledOnce();
  });

  it("reads a 204 as an empty body", async () => {
    const client = createBackendClient({ baseUrl: "", fetchImpl: fetching(new Response(null, { status: 204 })) });
    expect(await client.request("/p", z.undefined())).toEqual({ ok: true, data: undefined, status: 204 });
  });

  it("fails with `network` when the request cannot be made, and tells the log", async () => {
    const log = vi.fn();
    const client = createBackendClient({ baseUrl: "", fetchImpl: fetching(new TypeError("offline")), log });
    expect(await client.request("/p", schema)).toEqual({ ok: false, kind: "network" });
    expect(log).toHaveBeenCalledWith("Backend request failed", { path: "/p" });
  });

  it("fails with `invalid` and the status when the body is not JSON, on a success and on an error", async () => {
    const ok = createBackendClient({ baseUrl: "", fetchImpl: fetching(new Response("<html>", { status: 200 })) });
    expect(await ok.request("/p", schema)).toEqual({ ok: false, kind: "invalid", status: 200 });
    const bad = createBackendClient({ baseUrl: "", fetchImpl: fetching(new Response("<html>", { status: 502 })) });
    expect(await bad.request("/p", schema)).toEqual({ ok: false, kind: "invalid", status: 502 });
  });

  it("fails with `invalid` when a success does not match the schema", async () => {
    const client = createBackendClient({ baseUrl: "", fetchImpl: fetching(Response.json({ n: "one" })) });
    expect(await client.request("/p", schema)).toEqual({ ok: false, kind: "invalid", status: 200 });
  });

  it("fails with `http`, the status and the error code when the body is the error envelope", async () => {
    const log = vi.fn();
    const client = createBackendClient({ baseUrl: "", log, fetchImpl: fetching(Response.json({ error: { code: "NOT_ENROLLED", message: "No" } }, { status: 403 })) });
    expect(await client.request("/p", schema)).toEqual({ ok: false, kind: "http", status: 403, code: "NOT_ENROLLED" });
    expect(log).toHaveBeenCalledWith("Backend request failed", { path: "/p", status: 403, code: "NOT_ENROLLED" });
  });

  it("fails with `invalid` and the status when an error body is not the envelope", async () => {
    const client = createBackendClient({ baseUrl: "", fetchImpl: fetching(Response.json({ oops: true }, { status: 401 })) });
    expect(await client.request("/p", schema)).toEqual({ ok: false, kind: "invalid", status: 401 });
  });

  it("never logs when no log was given", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await createBackendClient({ baseUrl: "", fetchImpl: fetching(new TypeError("offline")) }).request("/p", schema);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  describe("timeout", () => {
    it("cuts a request that hangs once the step's time is up, and not before", async () => {
      vi.useFakeTimers();
      const fetchImpl = hang();
      const outcome = createBackendClient({ baseUrl: "", fetchImpl }).request("/p", schema, { timeout: "progressWrite" });
      await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.progressWrite - 1);
      expect((fetchImpl.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await outcome).toEqual({ ok: false, kind: "network" });
    });

    it("also covers reading the body", async () => {
      vi.useFakeTimers();
      const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => new Response(new ReadableStream({
        start(controller) { init?.signal?.addEventListener("abort", () => controller.error(init.signal!.reason)); },
      })));
      const outcome = createBackendClient({ baseUrl: "", fetchImpl }).request("/p", schema, { timeout: "progressWrite" });
      await vi.advanceTimersByTimeAsync(TIMEOUTS_MS.progressWrite);
      expect(await outcome).toEqual({ ok: false, kind: "invalid", status: 200 });
    });

    it("leaves a signal the caller gave as it is", async () => {
      const signal = new AbortController().signal;
      const fetchImpl = fetching(Response.json({ n: 1 }));
      await createBackendClient({ baseUrl: "", fetchImpl }).request("/p", schema, { signal });
      expect(fetchImpl).toHaveBeenCalledWith("/p", { signal });
    });
  });
});
