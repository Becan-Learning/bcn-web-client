import { getSessionCookie } from "better-auth/cookies";

/* هل في الطلب كوكي جلسة Better Auth؟ فحص سريع لا يتحقّق من صلاحيتها.

   نفس فحص `src/proxy.ts` (`getSessionCookie` بالبادئة الافتراضية): الخادم لا يضبط `cookiePrefix`،
   فالاسم `better-auth.session_token` وفي الإنتاج المؤمَّن `__Secure-better-auth.session_token`،
   والمكتبة تقبل الصيغتين وتقبل الفاصلة `-` بدل النقطة. الزائر بلا كوكي لا يستحقّ رحلة إلى الخادم. */
export function hasSessionCookie(cookie: string | null | undefined): cookie is string {
  return !!cookie && getSessionCookie(new Headers({ cookie })) !== null;
}
