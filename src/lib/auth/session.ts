import "server-only";

import { headers } from "next/headers";
import type { Locale } from "next-intl";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { AccountSession } from "./types";
import { safeNext } from "./next-path";
import { backendUrl } from "./backend";
import { BackendUnavailableError } from "./backend-outage";
import { hasSessionCookie } from "./session-cookie";
import { studentHeaders } from "./forwarded-headers";

const accountSessionSchema = z.object({
  user: z.object({
    id: z.string().min(1),
    name: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
    image: z.string().nullable().optional(),
    createdAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
    phoneNumber: z.string(),
    phoneNumberVerified: z.boolean(),
    institutionId: z.string(),
    majorId: z.string(),
    /* حقل ملحقة التحقق بخطوتين في نوع المستخدم؛ الخادم قد يغفله للحساب العادي. */
    twoFactorEnabled: z.boolean().nullable().default(null),
  }),
  session: z.object({
    id: z.string().min(1),
    userId: z.string().min(1),
    token: z.string(),
    expiresAt: z.coerce.date(),
    createdAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
    ipAddress: z.string().nullable().optional(),
    userAgent: z.string().nullable().optional(),
  }),
});

/* الجواب الصريح «لا جلسة» هو `200` بجسم `null` (أو `401`). أي شيء غيره (لا اتصال · 5xx · ردّ غير صالح)
   ليس «غير مسجَّل»: يُرمى `BackendUnavailableError` فتظهر شاشة الخطأ، ولا يُحوَّل طالبٌ مسجَّل إلى
   صفحة الدخول ولا يُعرض له وجه الزائر.

   عنوان الطالب يعبر مع الكوكي كما في قراءات `/me/*`: Better Auth يحدّ `get-session` بمئة طلب كل عشر ثوانٍ لكل عنوان
   ومسار، وبلا عنوان يقع كل طلب من خادم الويب في سلّة واحدة مشتركة فيردّ 429 عند نحو عشر صفحات مسجَّلة في الثانية.
   الـ429 يبقى انقطاعًا مع هذا (شاشة الخطأ وفيها إعادة المحاولة): الطالب المسجَّل الذي حُدَّ مؤقتًا لو عُدّ «غير مسجَّل»
   حُوِّل إلى الدخول من الصفحات المحمية أو رأى وجه الزائر في `/c/[code]` وهو مسجَّل، وهذا أضرّ من شاشة يعيد منها المحاولة. */
export async function getAccountFromHeaders(incoming: Pick<Headers, "get">): Promise<AccountSession | null> {
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}/api/auth/get-session`, {
      headers: studentHeaders(incoming),
      cache: "no-store",
    });
  } catch {
    console.error("Account session request failed");
    throw new BackendUnavailableError({ kind: "network" });
  }
  if (response.status === 401) return null;
  if (response.status !== 200) {
    console.error("Account session request failed", { status: response.status });
    throw new BackendUnavailableError({ kind: "http", status: response.status });
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    console.error("Invalid Account session response");
    throw new BackendUnavailableError({ kind: "invalid", status: response.status });
  }
  if (data === null) return null;
  const parsed = accountSessionSchema.safeParse(data);
  if (!parsed.success) {
    console.error("Invalid Account session response");
    throw new BackendUnavailableError({ kind: "invalid", status: response.status });
  }
  return parsed.data;
}

/* هل يحمل الطلب كوكي جلسة؟ يُسأل قبل بدء قراءات الطالب مبكرًا (انظر `hasSessionCookie`). */
export async function requestHasSessionCookie(): Promise<boolean> {
  return hasSessionCookie((await headers()).get("cookie"));
}

/* بلا كوكي لا رحلة إلى الخادم أصلًا: الزائر زائر. وبكوكي يرمي عند انقطاع الخادم. */
export async function getAccount(): Promise<AccountSession | null> {
  /* قراءة الطلب خارج التقاط أخطاء الشبكة كي لا نبتلع إشارات الرسم الديناميكي. */
  const incoming = await headers();
  if (!hasSessionCookie(incoming.get("cookie"))) return null;
  return getAccountFromHeaders(incoming);
}

export async function requireAccount(locale: Locale, path: string): Promise<AccountSession> {
  const accountSession = await getAccount();
  if (!accountSession) {
    return redirect({ locale, href: { pathname: "/sign-in", query: { next: safeNext(path) } } });
  }
  return accountSession;
}
