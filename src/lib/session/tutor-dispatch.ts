import { z } from "zod";
import { browserBackend } from "@/lib/backend/browser";

/* Calling the tutor (hand-off §3): `POST /api/v1/sessions/:id/tutor` with no body (the session's language and Paces are kept by the server when it opens). The server checks that the session is open and has a grant,
   makes sure an agent is dispatched to room `ss_<sessionId>`, and returns the join token. It is called when the student shows intent (focusing the
   text box or sending), not on the click alone (ADR 0003). Failure is not thrown: the outcome says what happened. */

const replySchema = z.object({ token: z.string().min(1), serverUrl: z.string().min(1) });

export type DispatchOutcome =
  | { kind: "ok"; token: string; serverUrl: string }
  /** 401: the sign-in session has ended. */
  | { kind: "signed-out" }
  /** 409 `SESSION_CLOSED` or 404: the session is no longer open; does not heal by repeating. */
  | { kind: "closed" }
  /** 502 `TUTOR_DISPATCH_FAILED` and anything else (network, timeout): may heal on another attempt. */
  | { kind: "failed" };

export type TutorDispatcher = (sessionId: string) => Promise<DispatchOutcome>;

export async function callTutor(
  sessionId: string,
  fetchImpl?: typeof fetch,
): Promise<DispatchOutcome> {
  const result = await browserBackend(fetchImpl).request(`/api/v1/sessions/${encodeURIComponent(sessionId)}/tutor`, replySchema, {
    method: "POST",
    cache: "no-store",
    timeout: "tutorDispatch",
  });
  if (result.ok) return { kind: "ok", ...result.data };
  if (result.kind === "network") {
    console.error("Calling the tutor failed");
    return { kind: "failed" };
  }
  if (result.status === 401) return { kind: "signed-out" };
  if (result.status === 404 || result.code === "SESSION_CLOSED") return { kind: "closed" };
  console.error("Calling the tutor failed", { status: result.status, errorCode: result.code });
  return { kind: "failed" };
}
