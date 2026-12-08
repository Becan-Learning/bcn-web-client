import { describe, expect, it, vi } from "vitest";
import type { BackendResult } from "./read-backend";
import { BackendUnavailableError, markHandled, ignoreOutage, isOutage, readOrNull, readOrThrow } from "./backend-outage";

const ok: BackendResult<string> = { ok: true, data: "data" };
const failure = (kind: "network" | "http" | "invalid", status?: number, code?: string): BackendResult<string> => ({ ok: false, kind, status, code });

describe("isOutage", () => {
  it("is false for a success", () => expect(isOutage(ok)).toBe(false));
  it.each([
    ["no connection", failure("network")],
    ["an invalid body", failure("invalid", 200)],
    ["an invalid error body on a 404", failure("invalid", 404)],
    ["a 500", failure("http", 500, "INTERNAL")],
    ["a 503", failure("http", 503)],
    ["a 408", failure("http", 408)],
    ["a 429", failure("http", 429)],
  ])("is true for %s", (_, result) => expect(isOutage(result)).toBe(true));
  it.each([404, 401, 403, 409, 422])("is false when the backend answers %i", (status) => {
    expect(isOutage(failure("http", status, "SOME_CODE"))).toBe(false);
  });
});

describe("readOrNull", () => {
  it("returns the data", () => expect(readOrNull(ok)).toBe("data"));
  it.each([404, 403, 409])("returns null for the backend's own %i", (status) => {
    expect(readOrNull(failure("http", status))).toBeNull();
  });
  it.each([failure("network"), failure("http", 500), failure("invalid", 200)])("throws BackendUnavailableError for %j", (result) => {
    expect(() => readOrNull(result)).toThrow(BackendUnavailableError);
  });
  it("carries the failure for the server log", () => {
    expect(() => readOrNull(failure("http", 502, "BAD_GATEWAY"))).toThrow(/http 502 BAD_GATEWAY/);
  });
});

describe("readOrThrow", () => {
  it("returns the data", () => expect(readOrThrow(ok)).toBe("data"));
  it.each([failure("network"), failure("http", 404), failure("http", 500), failure("invalid", 200)])("throws for %j", (result) => {
    expect(() => readOrThrow(result)).toThrow(BackendUnavailableError);
  });
});

describe("ignoreOutage", () => {
  it("turns an outage into null", async () => {
    await expect(Promise.reject(new BackendUnavailableError({ kind: "network" })).catch(ignoreOutage)).resolves.toBeNull();
  });
  it("lets any other error through", async () => {
    await expect(Promise.reject(new Error("dynamic rendering signal")).catch(ignoreOutage)).rejects.toThrow("dynamic rendering signal");
  });
});

describe("markHandled", () => {
  it("does not leave an unhandled rejection when nobody awaits the promise", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      markHandled(Promise.reject(new Error("never awaited")));
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
  it("still rejects for whoever does await it", async () => {
    await expect(markHandled(Promise.reject(new Error("awaited later")))).rejects.toThrow("awaited later");
  });
  it("passes the value through", async () => {
    await expect(markHandled(Promise.resolve(7))).resolves.toBe(7);
  });
});
