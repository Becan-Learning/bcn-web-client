import { useCallback, useSyncExternalStore } from "react";

/* هل يطابق شرط تنبيه قلب الشاشة (RotateNotice)؟ المسرح رأسي 2:3 (ADR 0015) فالجوال المقلوب على جنبه هو ما يُطلب قلبه
   إلى الوضع الرأسي. الشرط نفسه في CSS: المتغيّر `landscape-phone` في `globals.css` — عدّلهما معًا.

   جوال على جنبه: أفقي وارتفاعه قصير (≤ 30rem = 480px؛ أكبر الجوالات ≈ 430px ارتفاعًا) ومؤشره لمسي. العرض لا يصلح شرطًا:
   جوال على جنبه أعرض من 768px. واللمس يُخرج نافذة سطح مكتب قصيرة وعريضة (لوح أدوات المطوّر مثلًا).

   لقطة الخادم true لا false: الترطيب يرى «مغطّى»، فلا يبدأ عدّ فقاعة الدعم قبل أن يُعرف الاتجاه الحقيقي على العميل. */
export const LANDSCAPE_PHONE_MQ = "(orientation: landscape) and (max-height: 30rem) and (pointer: coarse)";

export function useLandscapePhone() {
  const subscribe = useCallback((notify: () => void) => {
    const mq = window.matchMedia(LANDSCAPE_PHONE_MQ);
    mq.addEventListener("change", notify);
    return () => mq.removeEventListener("change", notify);
  }, []);

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(LANDSCAPE_PHONE_MQ).matches,
    () => true,
  );
}
