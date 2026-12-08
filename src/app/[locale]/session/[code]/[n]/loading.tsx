import { LoadingStatus, Skeleton } from "@/components/becan/skeleton";

/* هيكل الحصة: سطح الجلسة الداكن نفسه (`data-surface="session"`) بشريطه العلوي وعموده، لا رأس الموقع ولا تذييله.
   الشريط: فراغ الحالة ثم عنوان الحصة في الوسط ثم زرّا الواتساب والخروج عند النهاية؛ والعمود هو عمود شاشة ما قبل
   البدء (الفصل · العنوان · المدة · لغة الشرح · «افتح الحصة») بأبعادها. كتل `Skeleton` بنبرة `surface` لا الافتراضية:
   فوق السطح الداكن تلك فاتحة صارخة. الـ`<main>` ظاهر لقارئ الشاشة (معلَم الصفحة قائم أثناء التحميل) وكتله وحدها مخفيّة. */
export default function Loading() {
  return (
    <div data-theme="dark" data-surface="session" className="relative flex h-dvh flex-col bg-ground text-ink">
      <LoadingStatus />
      <div className="flex shrink-0 items-center justify-between gap-3 px-3 py-1 md:px-4">
        <div className="w-22" />
        <Skeleton tone="surface" className="h-3 w-40" />
        <div className="flex">
          <Skeleton tone="surface" className="h-11 w-11 rounded-pill pointer-fine:md:h-8 pointer-fine:md:w-8" />
          <Skeleton tone="surface" className="h-11 w-11 rounded-pill pointer-fine:md:h-8 pointer-fine:md:w-8" />
        </div>
      </div>
      <main className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col px-5 py-8 md:justify-center md:py-10">
        <Skeleton tone="surface" className="h-4 w-16" />
        <Skeleton tone="surface" className="mt-2 h-10 w-3/4" />
        <Skeleton tone="surface" className="mt-4 h-5 w-24" />
        <Skeleton tone="surface" className="mt-5 h-11 w-52 rounded-pill" />
        <Skeleton tone="surface" className="mt-auto h-12 w-full rounded-pill md:mt-12 md:w-40" />
      </main>
    </div>
  );
}
