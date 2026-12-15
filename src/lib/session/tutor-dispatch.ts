import { z } from "zod";
import { backendErrorSchema } from "@/lib/courses/schema";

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

const TIMEOUT_MS = 15_000;

export async function callTutor(
  sessionId: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Promise<DispatchOutcome> {
  let response: Response;
  try {
    response = await fetchImpl(`/api/v1/sessions/${encodeURIComponent(sessionId)}/tutor`, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    console.error("Calling the tutor failed", error);
    return { kind: "failed" };
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const parsed = replySchema.safeParse(body);
    return parsed.success ? { kind: "ok", ...parsed.data } : { kind: "failed" };
  }
  if (response.status === 401) return { kind: "signed-out" };
  const code = backendErrorSchema.safeParse(body);
  const errorCode = code.success ? code.data.error.code : undefined;
  if (response.status === 404 || errorCode === "SESSION_CLOSED") return { kind: "closed" };
  console.error("Calling the tutor failed", { status: response.status, errorCode });
  return { kind: "failed" };
}
