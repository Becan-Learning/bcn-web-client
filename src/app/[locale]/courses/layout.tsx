import { getCourses } from "@/lib/auth/courses";
import { readOrThrow } from "@/lib/auth/backend-outage";
import { SegmentMessages } from "@/i18n/segment-messages";

/* قائمة المقررات صلب الصفحة: تعذّرها يُحسم هنا قبل أن يبدأ `loading.tsx` ببثّ الهيكل، لأن رمز الحالة لا يتغيّر
   بعد البثّ — وإلا أُجيب الزاحف بـ200 على شاشة خطأ. الآن يرمي قبل أي بايت فيعود 500 مع شاشة الخطأ. القراءة
   نفسها (مخزّنة خمس دقائق) تعيدها الصفحة فلا طلب ثانٍ عند النجاح؛ والفاشلة لا تُخزَّن فيصير طلبان. */
export default async function CoursesLayout({ children, params }: LayoutProps<"/[locale]/courses">) {
  readOrThrow(await getCourses());
  const { locale } = await params;
  /* رسائل المقطع للمتصفّح: `i18n/segments.ts`. */
  return <SegmentMessages scope="[locale]/courses" locale={locale}>{children}</SegmentMessages>;
}
