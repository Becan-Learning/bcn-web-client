import "server-only";

/* Spam guards for the forms: all on the server.
   A trap that fires is answered exactly like a success and nothing is sent, so we do not tip off the bot. */

export const MIN_FILL_MS = 3_000;
export const RATE_LIMIT = 5;
export const RATE_WINDOW_MS = 10 * 60 * 1000;

/** The trap field is filled by a bot alone; a person never sees it. */
export function isHoneypotTripped(value: unknown): boolean {
  return typeof value === "string" ? value.trim() !== "" : value != null;
}

/** Faster than 3 seconds, or with no valid time, or a time from the future = a bot. */
export function isTooFast(startedAt: unknown, now: number = Date.now()): boolean {
  if (typeof startedAt !== "number" || !Number.isFinite(startedAt)) return true;
  const elapsed = now - startedAt;
  return elapsed < MIN_FILL_MS;
}

/** The first address in `x-forwarded-for`. */
export function clientIp(headers: Headers): string {
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || "unknown";
}

/** An in-memory sliding-window rate limiter.
    **Per server instance**: it is not shared between instances and resets on restart,
    so it is a best-effort guard, not a guarantee. */
export function createRateLimiter({
  limit = RATE_LIMIT,
  windowMs = RATE_WINDOW_MS,
}: { limit?: number; windowMs?: number } = {}) {
  const hits = new Map<string, number[]>();

  return {
    /** Records an attempt; `false` if the key exceeds the limit within the window. */
    take(key: string, now: number = Date.now()): boolean {
      for (const [k, stamps] of hits) {
        if (stamps.every((t) => now - t >= windowMs)) hits.delete(k);
      }
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(now);
      hits.set(key, recent);
      return true;
    },
  };
}
