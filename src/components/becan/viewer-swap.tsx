"use client";

import type { ReactNode } from "react";
import { useAccount } from "@/lib/auth/client";

/* يبدّل جزءًا من صفحة ثابتة بنسخة الطالب المسجَّل بعد التركيب.

   الصفحة الثابتة لا تعرف من يقرؤها، فيُرسم الجزء المتأثّر بنسخة الزائر
   (وهي التي في HTML) وتُمرَّر نسخة الطالب جاهزةً من الخادم. الزائر لا
   يرى تغيّرًا أبدًا، وكذلك الطالب أثناء تحميل الجلسة (`isPending`) أو
   إن تعذّرت — لا يُستبدل شيء إلا بعد أن يثبت حساب. والنمط نفسه في
   `SiteAccountLink`، ومصدر الجلسة نفسه (Better Auth)، فلا طلب إضافي. */
export function ViewerSwap({ guest, student }: { guest: ReactNode; student: ReactNode }) {
  const { account } = useAccount();
  return account ? student : guest;
}
