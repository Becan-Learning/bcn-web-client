import "server-only";

import type { z } from "zod";
import { backendUrl } from "./backend";
import { createBackendClient, type BackendLog, type BackendRequest, type BackendResult } from "./client";

export type { BackendResult } from "./client";

/* The server's client: the absolute backend URL, and a log of every failure (the browser's callers log in their own words). */

/* A 401 whose body is the error envelope is an expected answer, not a fault (an expired cookie, with the read started before the account was queried), so it is not logged as an error. */
const logRead: BackendLog = (message, detail) => {
  if (detail.status === 401 && detail.code !== undefined) return;
  console.error(message, detail);
};

/* The session read answers `401` for "no session" every time a cookie has expired, whatever the body: it is never a fault. */
const logSessionRead: BackendLog = (message, detail) => {
  if (detail.status === 401) return;
  console.error(message, detail);
};

/* A page reads the data, not the HTTP status of a success, so the status is dropped here. */
async function requestFromServer<T>(path: string, schema: z.ZodType<T>, init: BackendRequest, log: BackendLog = logRead): Promise<BackendResult<T>> {
  const reply = await createBackendClient({ baseUrl: backendUrl(), log }).request(path, schema, init);
  return reply.ok ? { ok: true, data: reply.data } : reply;
}

/** A read of the backend's API (`/api/v1`): `path` starts after it. */
export function readBackend<T>(path: string, schema: z.ZodType<T>, init: BackendRequest): Promise<BackendResult<T>> {
  return requestFromServer(`/api/v1${path}`, schema, init);
}

/** The Better Auth session read (`/api/auth/get-session`). */
export function readAuthSession<T>(schema: z.ZodType<T>, init: BackendRequest): Promise<BackendResult<T>> {
  return requestFromServer("/api/auth/get-session", schema, init, logSessionRead);
}
