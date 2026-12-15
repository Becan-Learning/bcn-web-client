import "server-only";

import { z } from "zod";
import { backendUrl } from "./backend";
import { backendErrorSchema } from "@/lib/courses/schema";

export type BackendResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: "network" | "http" | "invalid"; status?: number; code?: string };

export async function readBackend<T>(path: string, schema: z.ZodType<T>, init: RequestInit): Promise<BackendResult<T>> {
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}/api/v1${path}`, init);
  } catch {
    console.error("Backend request failed", { path });
    return { ok: false, kind: "network" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    console.error("Invalid backend JSON", { path, status: response.status });
    return { ok: false, kind: "invalid", status: response.status };
  }
  if (!response.ok) {
    const parsed = backendErrorSchema.safeParse(data);
    /* A 401 from a `/me/*` read is an expected answer, not a fault (an expired cookie, with the read started before the account was queried), so it is not logged as an error. */
    if (!(response.status === 401 && parsed.success)) {
      console.error("Backend request failed", { path, status: response.status, code: parsed.success ? parsed.data.error.code : undefined });
    }
    return parsed.success
      ? { ok: false, kind: "http", status: response.status, code: parsed.data.error.code }
      : { ok: false, kind: "invalid", status: response.status };
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    console.error("Invalid backend response", { path, status: response.status });
    return { ok: false, kind: "invalid", status: response.status };
  }
  return { ok: true, data: parsed.data };
}
