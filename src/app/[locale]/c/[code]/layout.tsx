import { notFound } from "next/navigation";
import { getCourse } from "@/lib/auth/courses";
import { readOrNull } from "@/lib/auth/backend-outage";
import { SegmentMessages } from "@/i18n/segment-messages";

/* وجود المقرر يُحسم هنا قبل أن يبدأ `loading.tsx` ببثّ الهيكل: بعد بدء البثّ لا يتغيّر رمز الحالة، فمقرر
   مجهول كان سيُجاب بـ200 (مع `noindex`) حتى للزاحف. هنا `notFound()` قبل أي بايت فيعود 404 حقيقيًا، وانقطاع
   الخادم يرمي قبله فيعود 500 مع شاشة الخطأ. القراءة نفسها (مخزّنة خمس دقائق) تعيدها الصفحة فلا طلب ثانٍ عند النجاح؛ والفاشلة لا تُخزَّن فيصير طلبان. */
export default async function CourseLayout({ children, params }: LayoutProps<"/[locale]/c/[code]">) {
  const { code, locale } = await params;
  if (readOrNull(await getCourse(code)) === null) notFound();
  /* رسائل المقطع للمتصفّح: `i18n/segments.ts`. */
  return <SegmentMessages scope="[locale]/c/[code]" locale={locale}>{children}</SegmentMessages>;
}
