"use client";

import { useEffect, useRef } from "react";

/**
 * شريط الانقطاع («تعذّر الاتصال» و«حاول مرة ثانية») يُعالَج وحده حين تعود الشبكة، فالطالب لا يضغط والجهاز عاد متّصلًا.
 *
 * - `online` وهو في الانقطاع: محاولة واحدة؛ وكذلك حين يعود التبويب ظاهرًا (`online` لا يصل دائمًا في بعض متصفحات الجوال) إلا إن قال
 *   المتصفح إنه بلا اتصال (محاولة تفشل فورًا لا تفيد، و`online` آتٍ).
 * - لا حلقة: لا شيء يُنفَّذ إلا بحدث، وكل مصدر يُسلَّح بنقيضه (`offline` للأول، إخفاء التبويب للثاني)؛ فمحاولة آلية فشلت يبقى الشريط
 *   بزرّه اليدوي إلى أن يسبق `offline` حدث `online` جديد.
 * - لا تضاعف: بعد المحاولة يُعدّ الشريط غير منقطع في اللحظة نفسها (قبل إعادة الرسم)، فحدثان متتاليان لا ينتجان محاولتين، والمحاولة
 *   الجارية (الشريط زال) لا تُعاد.
 * - لا محاولة آلية والطالب في نقاش أو إجابة حيّة تجري (`hold`، من `snapshot.discussion`): إعادة بناء النواة تتلف تدفّق «اسأل» وتغلق رابط الغرفة،
 *   فيُقطع الجواب لأن الطالب بدّل التبويب وعاد. الحدث يُتجاهل ولا يُستهلك تسليحه، ولا تُؤجَّل المحاولة إلى ما بعد النقاش: زوال النقاش لا يُطلق
 *   شيئًا، ويبقى الشريط بزرّه اليدوي حتى تأتي عودة جديدة.
 * - الزرّ اليدوي كما هو: نداؤه `retry` نفسه، بقرار الطالب.
 */
export function useRecoverOnReturn(cut: boolean, retry: () => void, hold = false) {
  const live = useRef({ cut, retry, hold });
  useEffect(() => {
    live.current = { cut, retry, hold };
  });

  useEffect(() => {
    let onlineArmed = true;
    let visibleArmed = true;
    const attempt = () => {
      live.current.cut = false;
      live.current.retry();
    };
    const onOnline = () => {
      if (!onlineArmed || !live.current.cut || live.current.hold) return;
      onlineArmed = false;
      attempt();
    };
    const onOffline = () => {
      onlineArmed = true;
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        visibleArmed = true;
        return;
      }
      if (!visibleArmed || !live.current.cut || live.current.hold || navigator.onLine === false) return;
      visibleArmed = false;
      attempt();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
}
