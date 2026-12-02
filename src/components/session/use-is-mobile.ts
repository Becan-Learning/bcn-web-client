import { useCallback, useSyncExternalStore } from "react";

/* الجوال = دون md (48rem): مسار الدروس وورقة الفهرس بدل العمود. نفس حدّ `md:` في CSS، فما يقرّره هنا (أيّ شكل للفهرس
   يُفتح) يطابق ما يُرسم. لقطة الخادم «ليس جوالًا»: الفهرس مطويّ عند التحميل في الحالين فلا فرق قبل الترطيب. */
const MOBILE_MQ = "(max-width: 47.9375rem)";

export function useIsMobile() {
  const subscribe = useCallback((notify: () => void) => {
    const mq = window.matchMedia(MOBILE_MQ);
    mq.addEventListener("change", notify);
    return () => mq.removeEventListener("change", notify);
  }, []);

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MOBILE_MQ).matches,
    () => false,
  );
}
