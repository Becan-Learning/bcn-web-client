import { useEffect, useState } from "react";

/* فقاعة «الدعم من هنا» تظهر مرة واحدة حين تُرسم الشاشة ثم تختفي وحدها: تنبيه لمرة واحدة لا حالة تتبع الجلسة. تُرسم في الخادم
   وفي الترطيب كما في المتصفح، والعدّ يبدأ مع التركيب. */
export const SUPPORT_HINT_MS = 3_000;

export function useSupportHint() {
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), SUPPORT_HINT_MS);
    return () => clearTimeout(timer);
  }, []);

  return !expired;
}
