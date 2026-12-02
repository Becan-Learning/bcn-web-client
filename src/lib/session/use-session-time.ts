"use client";

import { useEffect, useState } from "react";
import { createSessionTime, type SessionTime } from "./session-time";

/** زمن حصةٍ مفتوحة: النبض يبدأ مع الشاشة ويتوقف بتركها، وإخفاء الصفحة أو مغادرتها تُرسل نبضة أخيرة بـ`keepalive`. */
export function useSessionTime(sessionId: string, { onSignedOut }: { onSignedOut: () => void }): SessionTime {
  const [time] = useState(() => createSessionTime({ sessionId, onSignedOut }));
  useEffect(() => {
    time.setOnSignedOut(onSignedOut);
  }, [time, onSignedOut]);

  useEffect(() => {
    time.start();
    /* `pagehide` وإخفاء التبويب: نبضة فقط، لا `end`. إعادة تحميل الصفحة تكمل الحصة نفسها (`POST /sessions` يكمل
       المفتوحة لنفس الفصل) فلا تحرق حصة من الدورة؛ والخادم يغلق ما سكت 120 ثانية. */
    const onHide = () => time.flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") time.flush();
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      time.release();
    };
  }, [time]);

  return time;
}
