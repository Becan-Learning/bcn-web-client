import { z } from "zod";
import type { HeartbeatReply } from "@becan/player";
import { timeoutSignal } from "./timeouts";

/* The two session-time calls (hand-off §2): `POST /sessions/:id/heartbeat` and `POST /sessions/:id/end`.
   A plain POST request with the session cookies (no beacon, and nothing that depends on the cookie alone). `keepalive` keeps the request
   alive after the page is left. Failure is not thrown: the outcome says whether it was a reply or a failure, and the caller decides. */

const replySchema = z.object({
  state: z.enum(["open", "grant_spent", "superseded", "closed"]),
  secondsLeft: z.number(),
});

/** The end reason the server accepts; `superseded` and `closed` are not sent (the server already closed the session). */
export type EndReason = "student" | "time_up" | "idle";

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

export function createSessionTimeClient(fetchImpl: typeof fetch = (...args) => fetch(...args)): SessionTimeClient {
  const post = (sessionId: string, action: "heartbeat" | "end", body: unknown, keepalive: boolean) =>
    fetchImpl(`/api/v1/sessions/${encodeURIComponent(sessionId)}/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      keepalive,
      signal: timeoutSignal("sessionTime"),
    });

  return {
    async heartbeat(sessionId, countedSeconds, options) {
      try {
        const response = await post(sessionId, "heartbeat", { countedSeconds }, options?.keepalive ?? false);
        if (response.status === 401) return { kind: "signed-out" };
        if (response.status === 404) return { kind: "gone" };
        if (!response.ok) {
          console.error("Heartbeat failed", { status: response.status });
          return { kind: "failed" };
        }
        const parsed = replySchema.safeParse(await response.json().catch(() => null));
        return parsed.success ? { kind: "reply", reply: parsed.data } : { kind: "failed" };
      } catch (error) {
        console.error("Heartbeat failed", error);
        return { kind: "failed" };
      }
    },
    async end(sessionId, reason) {
      try {
        const response = await post(sessionId, "end", { reason }, true);
        if (!response.ok) console.error("Ending the session failed", { status: response.status });
        return response.ok;
      } catch (error) {
        console.error("Ending the session failed", error);
        return false;
      }
    },
  };
}
