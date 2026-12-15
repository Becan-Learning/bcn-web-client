import { createBackendClient } from "./client";

/* The browser's client: same origin, so `/api/v1/*` reaches the backend through the rewrite in `next.config.ts` and the account cookie travels by itself.
   Callers keep their own `fetchImpl` parameter, which the tests replace. */
export function browserBackend(fetchImpl?: typeof fetch) {
  return createBackendClient({ baseUrl: "", fetchImpl });
}
