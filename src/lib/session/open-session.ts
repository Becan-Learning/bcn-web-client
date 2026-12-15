import { z } from "zod";
import type { Pace, ResumePoint } from "@becan/player";
import { backendErrorSchema, paceSchema } from "@/lib/courses/schema";
import type { ExplanationLanguage } from "@/components/session/explanation-language";
import { timeoutSignal } from "./timeouts";

/* Opening the session — `POST /api/v1/sessions` (hand-off §1). No room and no agent: the server checks the usage limits
   and returns the grant, the resume point, the Pace and the session's Paces, and rejects with 409 a language the Chapter does not offer. It replaces requesting a LiveKit token. */

const resumeSchema = z.object({ lesson: z.string().min(1), topic: z.string().min(1), finished: z.boolean() });

export const openedSessionSchema = z.object({
  sessionId: z.string().min(1),
  grantedSeconds: z.number(),
  secondsLeft: z.number(),
  sessionLimit: z.enum(["allowance", "session"]),
  liveAnswers: z.object({ cap: z.number().nullable(), used: z.number() }),
  resume: resumeSchema.nullable(),
  pace: paceSchema,
  /** The session's Paces (ADR 0019): those the Chapter offered in its language when the session opened, ordered detailed, regular, review; `pace` is always one of them */
  paces: z.array(paceSchema).min(1),
});

export type OpenedSession = {
  sessionId: string;
  grantedSeconds: number;
  secondsLeft: number;
  sessionLimit: "allowance" | "session";
  liveAnswers: { cap: number | null; used: number };
  resume: ResumePoint;
  pace: Pace;
  paces: Pace[];
};

export type OpenOutcome =
  | { kind: "opened"; session: OpenedSession }
  /** The session or minutes limit (the server may reject it while the page saw it as available): the exhausted state is shown directly from this outcome. */
  | { kind: "used-up" }
  /** The sign-in session has ended: the student goes back to sign-in. */
  | { kind: "signed-out" }
  /** Not signed in, or the Chapter is not published: the page is re-read and decides. */
  | { kind: "not-allowed" }
  /** 409 `LANGUAGE_NOT_AVAILABLE`: the Chapter does not offer this language (the page's availability is stale): no session was opened, and the page is re-read by reloading it. */
  | { kind: "language-not-available" }
  | { kind: "failed" };

/* It has a timeout (`timeouts.ts`) that covers reading the body, and when it expires the result is `failed` like any failure, so the student goes back to «حاول مرة ثانية». Cutting the request does no harm even if
   the server carried it out: `POST /sessions` resumes the session already open for the same Chapter, so the next attempt opens the same session, not a second one. */
export async function openSession(
  input: { courseId: string; chapterNumber: number; language: ExplanationLanguage },
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Promise<OpenOutcome> {
  let response: Response;
  try {
    response = await fetchImpl("/api/v1/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      cache: "no-store",
      signal: timeoutSignal("openSession"),
    });
  } catch {
    return { kind: "failed" };
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const parsed = openedSessionSchema.safeParse(body);
    return parsed.success ? { kind: "opened", session: parsed.data } : { kind: "failed" };
  }
  if (response.status === 401) return { kind: "signed-out" };
  const code = backendErrorSchema.safeParse(body);
  const errorCode = code.success ? code.data.error.code : undefined;
  if (response.status === 403 && (errorCode === "SESSIONS_USED_UP" || errorCode === "MINUTES_USED_UP")) return { kind: "used-up" };
  if (response.status === 409 && errorCode === "LANGUAGE_NOT_AVAILABLE") return { kind: "language-not-available" };
  if (errorCode === "NOT_ENROLLED" || errorCode === "CHAPTER_NOT_PUBLISHED") return { kind: "not-allowed" };
  return { kind: "failed" };
}
