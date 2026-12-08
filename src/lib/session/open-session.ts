import { z } from "zod";
import type { Pace, ResumePoint } from "@becan/player";
import { backendErrorSchema } from "@/lib/courses/schema";
import type { ExplanationLanguage } from "@/components/session/explanation-language";
import { timeoutSignal } from "./timeouts";

/* فتح الحصة — `POST /api/v1/sessions` (hand-off §1). لا غرفة ولا وكيل: الخادم يفحص حدود الاستخدام
   ويعيد المنحة ونقطة الاستئناف والإيقاع. يحلّ محلّ طلب رمز LiveKit. */

const resumeSchema = z.object({ lesson: z.string().min(1), topic: z.string().min(1), finished: z.boolean() });

export const openedSessionSchema = z.object({
  sessionId: z.string().min(1),
  grantedSeconds: z.number(),
  secondsLeft: z.number(),
  sessionLimit: z.enum(["allowance", "session"]),
  liveAnswers: z.object({ cap: z.number().nullable(), used: z.number() }),
  resume: resumeSchema.nullable(),
  pace: z.enum(["detailed", "standard", "revision"]),
});

export type OpenedSession = {
  sessionId: string;
  grantedSeconds: number;
  secondsLeft: number;
  sessionLimit: "allowance" | "session";
  liveAnswers: { cap: number | null; used: number };
  resume: ResumePoint;
  pace: Pace;
};

export type OpenOutcome =
  | { kind: "opened"; session: OpenedSession }
  /** حدّ الحصص أو الدقائق (قد يرفضه الخادم والصفحة رأته متاحًا): تُعرض حالة الاستنفاد من هذا الناتج مباشرة. */
  | { kind: "used-up" }
  /** انتهت جلسة الدخول: يعود الطالب إلى تسجيل الدخول. */
  | { kind: "signed-out" }
  /** غير مسجَّل أو الفصل غير منشور: تُعاد قراءة الصفحة فتقرّر. */
  | { kind: "not-allowed" }
  | { kind: "failed" };

/* له مهلة (`timeouts.ts`) تشمل قراءة الجسم، وعند انتهائها `failed` كأي تعذّر فيعود الطالب إلى «حاول مرة ثانية». قطع الطلب لا يضرّ حتى لو
   نفّذه الخادم: `POST /sessions` يكمل الحصة المفتوحة لنفس الفصل فتفتح المحاولة التالية الحصة نفسها لا حصة ثانية. */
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
  if (errorCode === "NOT_ENROLLED" || errorCode === "CHAPTER_NOT_PUBLISHED") return { kind: "not-allowed" };
  return { kind: "failed" };
}
