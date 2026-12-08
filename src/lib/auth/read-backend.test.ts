import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { readBackend } from "./read-backend";

vi.mock("server-only", () => ({}));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function answer(response: Response | Error) {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", response instanceof Error ? vi.fn().mockRejectedValue(response) : vi.fn().mockResolvedValue(response));
  vi.stubEnv("BACKEND_URL", "https://backend.example.com");
  return error;
}
const read = () => readBackend("/me/enrollments", z.array(z.string()), {});
const unauthorized = () => Response.json({ error: { code: "UNAUTHORIZED", message: "Sign in" } }, { status: 401 });

describe("readBackend logging", () => {
  it("returns a 401 without logging it: a stale cookie is an expected answer, not a failure", async () => {
    const error = answer(unauthorized());
    expect(await read()).toEqual({ ok: false, kind: "http", status: 401, code: "UNAUTHORIZED" });
    expect(error).not.toHaveBeenCalled();
  });
  it.each([
    ["a 403", () => Response.json({ error: { code: "FORBIDDEN", message: "No" } }, { status: 403 })],
    ["a 429", () => Response.json({ error: { code: "RATE_LIMITED", message: "Slow" } }, { status: 429 })],
    ["a 500", () => Response.json({ error: { code: "INTERNAL", message: "Down" } }, { status: 500 })],
    ["a 401 whose body is not the error envelope", () => new Response("<html>", { status: 401 })],
    ["a network failure", () => new Error("Unreachable")],
  ])("still logs %s", async (_, make) => {
    const error = answer(make());
    await read();
    expect(error).toHaveBeenCalledOnce();
  });
});
