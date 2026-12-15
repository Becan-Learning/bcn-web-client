import type { z } from "zod";
import { backendErrorSchema } from "@/lib/courses/schema";
import { timeoutSignal, type TimeoutStep } from "@/lib/session/timeouts";

/* The one way to call the backend. It is framework-free (no `server-only`, no Next): the base URL and the credentials are injected, so the same code serves the
   browser (same origin, the cookie travels by itself) and the server (the absolute `BACKEND_URL` plus the student's forwarded headers in `init.headers`).

   It does not throw and it does not log: the outcome says what happened and the caller maps it to what its screen needs. Only the web's case is built (same origin with the cookie); there is no token auth. */

export type BackendFailure = { ok: false; kind: "network" | "http" | "invalid"; status?: number; code?: string };

/** What a server read hands to a page: the data, or why there is none. */
export type BackendResult<T> = { ok: true; data: T } | BackendFailure;

/** What the client returns: a `BackendResult` whose success also carries the HTTP status, for a caller that tells `200` from `201` or `204`. */
export type BackendReply<T> = { ok: true; data: T; status: number } | BackendFailure;

export type BackendRequest = RequestInit & {
  /** A step of `timeouts.ts`: the request is cut when it expires, and the limit covers reading the body. Not combined with `signal`. */
  timeout?: TimeoutStep;
};

/** Why a call failed, for a caller that logs: `message` is the log line and `detail` its fields. */
export type BackendLog = (message: string, detail: { path: string; status?: number; code?: string }) => void;

export type BackendClientOptions = {
  /** `""` for the browser (same origin); the absolute backend URL on the server. */
  baseUrl: string;
  /** Passed to `fetch` only when given. Leaving it out is `same-origin`, which sends the account cookie on the web's own paths. */
  credentials?: RequestCredentials;
  /** Replaced by the tests. Resolved at call time so a stubbed global `fetch` is seen. */
  fetchImpl?: typeof fetch;
  /** Told about every failure. The client itself never logs. */
  log?: BackendLog;
};

export type BackendClient = {
  /** `path` is the full path under the base (`/api/v1/me/allowance`). A `204` has no body and is read as `undefined`. */
  request<T>(path: string, schema: z.ZodType<T>, init?: BackendRequest): Promise<BackendReply<T>>;
};

export function createBackendClient(options: BackendClientOptions): BackendClient {
  const { baseUrl, credentials, log } = options;
  const send = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  return {
    async request<T>(path: string, schema: z.ZodType<T>, request: BackendRequest = {}): Promise<BackendReply<T>> {
      const { timeout, ...rest } = request;
      const init: RequestInit = { ...rest };
      if (timeout) init.signal = timeoutSignal(timeout);
      if (credentials) init.credentials = credentials;

      let response: Response;
      try {
        response = await send(`${baseUrl}${path}`, init);
      } catch {
        log?.("Backend request failed", { path });
        return { ok: false, kind: "network" };
      }

      let data: unknown;
      if (response.status === 204) {
        data = undefined;
      } else {
        try {
          data = await response.json();
        } catch {
          log?.("Invalid backend JSON", { path, status: response.status });
          return { ok: false, kind: "invalid", status: response.status };
        }
      }

      if (!response.ok) {
        const parsed = backendErrorSchema.safeParse(data);
        log?.("Backend request failed", { path, status: response.status, code: parsed.success ? parsed.data.error.code : undefined });
        return parsed.success
          ? { ok: false, kind: "http", status: response.status, code: parsed.data.error.code }
          : { ok: false, kind: "invalid", status: response.status };
      }

      const parsed = schema.safeParse(data);
      if (!parsed.success) {
        log?.("Invalid backend response", { path, status: response.status });
        return { ok: false, kind: "invalid", status: response.status };
      }
      return { ok: true, data: parsed.data, status: response.status };
    },
  };
}
