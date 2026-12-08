import { z } from "zod";
import type { HeartbeatReply } from "@becan/player";
import { timeoutSignal } from "./timeouts";

/* مكالمتا زمن الحصة (hand-off §2): `POST /sessions/:id/heartbeat` و`POST /sessions/:id/end`.
   طلب POST عادي بكوكيز الجلسة (لا beacon ولا شيء يعتمد على الكوكي وحده). `keepalive` يُبقي الطلب
   حيًّا بعد مغادرة الصفحة. الفشل لا يُرمى: الناتج يقول إن كان ردًّا أم تعذّرًا، فيقرّر المستدعي. */

const replySchema = z.object({
  state: z.enum(["open", "grant_spent", "superseded", "closed"]),
  secondsLeft: z.number(),
});

/** سبب الإنهاء الذي يقبله الخادم؛ `superseded` و`closed` لا تُرسل (الخادم أغلق الحصة أصلًا). */
export type EndReason = "student" | "time_up" | "idle";

/** `signed-out`: 401، لا يشفى بالتكرار (يعود الطالب إلى الدخول). `gone`: 404، الخادم لا يعرف الحصة. `failed`: ما عداهما، يُعاد في النبضة التالية. */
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
