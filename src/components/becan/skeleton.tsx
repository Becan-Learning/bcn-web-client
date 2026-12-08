import { getTranslations } from "next-intl/server";

/* هيكل التحميل — كتل بسيطة في موضع ما سيصل، بالتوكنات وحدها: لا لغة تصميم جديدة ولا دوّارة.

   الكتلة تنبض نبضًا هادئًا لمن لا يطلب تقليل الحركة، وتبقى ساكنة لمن يطلبه (`motion-safe`).
   كل كتلة `aria-hidden`: ما يُقرأ لقارئ الشاشة إعلان واحد مهذّب (`LoadingStatus`) لا عشرات الكتل.
   الأبعاد من الصفحة الحقيقية كي لا تقفز الصفحة حين يصل المحتوى؛ وكل صفحة تضع هيكلها `loading.tsx` جنبها. */

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`rounded-md bg-tint-aubergine motion-safe:animate-pulse ${className}`} />;
}

/* إعلان واحد مهذّب (`role="status"` = `aria-live="polite"`) لقارئ الشاشة، لا يراه المبصر. */
export async function LoadingStatus() {
  const t = await getTranslations("Loading");
  return <p role="status" className="sr-only">{t("status")}</p>;
}
