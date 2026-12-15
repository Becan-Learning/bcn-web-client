import type { BackendResult } from "./read-backend";

/* A server outage is not read as "not found", "you are not signed in" or "an empty list".

   `readBackend` returns a typed result and does not throw, so the page reads it according to what it needs. An outage
   (no connection · 5xx · 408 · 429 · a response that does not match the schema) is thrown here and caught by `error.tsx`;
   an explicit server response (404 and its kin) is an answer whose meaning the page decides. */

/** The server gave no answer a decision can be built on: the error screen is shown, not a 404. */
export class BackendUnavailableError extends Error {
  constructor(readonly failure: { kind: "network" | "http" | "invalid"; status?: number; code?: string }) {
    super(`Backend unavailable (${failure.kind}${failure.status ? ` ${failure.status}` : ""}${failure.code ? ` ${failure.code}` : ""})`);
    this.name = "BackendUnavailableError";
  }
}

/** An outage with no answer: network, an invalid response, a 5xx, or a request to retry later (408 · 429). */
export function isOutage<T>(result: BackendResult<T>): result is Extract<BackendResult<T>, { ok: false }> {
  if (result.ok) return false;
  if (result.kind !== "http") return true;
  const status = result.status ?? 0;
  return status >= 500 || status === 408 || status === 429;
}

function outage(result: Extract<BackendResult<unknown>, { ok: false }>) {
  return new BackendUnavailableError({ kind: result.kind, status: result.status, code: result.code });
}

/** The data, or `null` if the server refused explicitly (404 · 403 · 409…); throws on an outage.
    `readOrNull(result) ?? notFound()`: absent is absent, and an outage is an outage. */
export function readOrNull<T>(result: BackendResult<T>): T | null {
  if (result.ok) return result.data;
  if (isOutage(result)) throw outage(result);
  return null;
}

/** The data, and throws on any failure: for a read the page is meaningless without (the course list). */
export function readOrThrow<T>(result: BackendResult<T>): T {
  if (result.ok) return result.data;
  throw outage(result);
}

/** `catch` for an optional read: an outage means "none" and anything else (Next dynamic-rendering signals) passes through. */
export function ignoreOutage(error: unknown): null {
  if (error instanceof BackendUnavailableError) return null;
  throw error;
}

/** Marks a promise started early as "handled": if it rejects before an `await` reaches it (because an earlier branch threw or redirected),
    no "unhandled rejection" appears. Whoever awaits the reference still sees the rejection unchanged. */
export function markHandled<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {});
  return promise;
}
