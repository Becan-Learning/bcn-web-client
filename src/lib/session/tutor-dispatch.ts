import { z } from "zod";
import { backendErrorSchema } from "@/lib/courses/schema";
import type { ExplanationLanguage } from "@/components/session/explanation-language";

/* نداء المدرّس (hand-off §3): `POST /api/v1/sessions/:id/tutor` بـ`{ language }`. الخادم يتأكد أن الحصة مفتوحة وفيها منحة،
   ويضمن أن وكيلًا مُرسَلًا إلى غرفة `ss_<sessionId>`، ويعيد رمز الانضمام. يُنادى حين يُظهر الطالب نيّة (تركيز صندوق
   الكتابة أو الإرسال) لا عند النقر وحده (ADR 0003). الفشل لا يُرمى: الناتج يقول ما حدث. */

const replySchema = z.object({ token: z.string().min(1), serverUrl: z.string().min(1) });

export type DispatchOutcome =
  | { kind: "ok"; token: string; serverUrl: string }
  /** 401: انتهت جلسة الدخول. */
  | { kind: "signed-out" }
  /** 409 `SESSION_CLOSED` أو 404: الحصة لم تعد مفتوحة؛ لا يشفى بالتكرار. */
  | { kind: "closed" }
  /** 502 `TUTOR_DISPATCH_FAILED` وما عداه (شبكة، مهلة): قد يشفى بمحاولة أخرى. */
  | { kind: "failed" };

export type TutorDispatcher = (sessionId: string, language: ExplanationLanguage) => Promise<DispatchOutcome>;

const TIMEOUT_MS = 15_000;

export async function callTutor(
  sessionId: string,
  language: ExplanationLanguage,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Promise<DispatchOutcome> {
  let response: Response;
  try {
    response = await fetchImpl(`/api/v1/sessions/${encodeURIComponent(sessionId)}/tutor`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language }),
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
