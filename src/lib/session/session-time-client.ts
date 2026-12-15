import { z } from "zod";
import type { HeartbeatReply } from "@becan/player";
import { browserBackend } from "@/lib/backend/browser";

/* The two session-time calls (hand-off §2): `POST /sessions/:id/heartbeat` and `POST /sessions/:id/end`.
   A plain POST request with the session cookies (no beacon, and nothing that depends on the cookie alone). `keepalive` keeps the request
   alive after the page is left. Failure is not thrown: the outcome says whether it was a reply or a failure, and the caller decides. */

/* The reply is the state only (ADR 0021): no Plan limits Session time, so there is no grant, no seconds left and no `grant_spent`. */
const replySchema = z.object({ state: z.enum(["open", "superseded", "closed"]) });

/** What the vendored player's `HeartbeatReply` type still asks for on every reply (bcn-stage#45 removes it). The player only stores it and never ends on it, so any positive number does. */
const SECONDS_LEFT_FOR_PLAYER = Number.MAX_SAFE_INTEGER;

/** The reply as the player's type wants it */
export function replyForPlayer(state: z.infer<typeof replySchema>["state"]): HeartbeatReply {
  return { state, secondsLeft: SECONDS_LEFT_FOR_PLAYER };
}

/** The end reason the server accepts from this app; `superseded` and `closed` are not sent (the server already closed the session). */
export type EndReason = "student" | "idle";

/** `signed-out`: 401, does not heal by repeating (the student goes back to sign-in). `gone`: 404, the server does not know the session. `failed`: anything else, retried on the next heartbeat. */
export type HeartbeatResult =
  | { kind: "reply"; reply: HeartbeatReply }
  | { kind: "signed-out" }
  | { kind: "gone" }
  | { kind: "failed" };

export type SessionTimeClient = {
  heartbeat(sessionId: string, countedSeconds: number, options?: { keepalive?: boolean }): Promise<HeartbeatResult>;
  end(sessionId: string, reason: EndReason): Promise<boolean>;
};

export function createSessionTimeClient(fetchImpl?: typeof fetch): SessionTimeClient {
  const backend = browserBackend(fetchImpl);
  const post = <T>(sessionId: string, action: "heartbeat" | "end", body: unknown, keepalive: boolean, schema: z.ZodType<T>) =>
    backend.request(`/api/v1/sessions/${encodeURIComponent(sessionId)}/${action}`, schema, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      keepalive,
      timeout: "sessionTime",
    });

  return {
    async heartbeat(sessionId, countedSeconds, options) {
      const result = await post(sessionId, "heartbeat", { countedSeconds }, options?.keepalive ?? false, replySchema);
      if (result.ok) return { kind: "reply", reply: replyForPlayer(result.data.state) };
      if (result.status === 401) return { kind: "signed-out" };
      if (result.status === 404) return { kind: "gone" };
      console.error("Heartbeat failed", { status: result.status, kind: result.kind });
      return { kind: "failed" };
    },
    async end(sessionId, reason) {
      /* Only whether the server took it matters, not the reply's body: a 2xx whose body is not JSON still counts */
      const result = await post(sessionId, "end", { reason }, true, z.unknown());
      const taken = result.ok || (result.status !== undefined && result.status >= 200 && result.status < 300);
      if (!taken) console.error("Ending the session failed", { status: result.status, kind: result.kind });
      return taken;
    },
  };
}
