"use client";

import { startTransition } from "react";
import { useRouter } from "@/i18n/navigation";

/* إعادة المحاولة في شاشتَي الخطأ (`[locale]/error.tsx` و`global-error-content.tsx`).

   `reset` وحده يمسح حالة الحدّ في المتصفح فيُعيد رسم الشجرة التي وصلت (وفيها الخطأ نفسه مرميًّا من الخادم)
   فيعود الخطأ فورًا بلا طلب. لذا `router.refresh()` يطلب شجرة جديدة، و`reset` معه في الانتقال نفسه فلا تُستبدل
   الشاشة إلا حين تصل الشجرة الجديدة. يحتاج مزوّد اللغة فوقه (`useRouter` من `@/i18n/navigation` يقرأ اللغة).

   `reset` قد لا يصل: في `next dev` ترسم لوحة المطوّر `global-error` بخاصية `error` وحدها
   (`app-dev-overlay-error-boundary.js`)، فلا يُستدعى إلا إن كان دالّة. */
export function useRetry(reset: (() => void) | undefined) {
  const router = useRouter();
  return () => startTransition(() => {
    router.refresh();
    if (typeof reset === "function") reset();
  });
}
