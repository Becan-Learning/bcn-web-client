import { LoadingStatus } from "@/components/becan/skeleton";

/* هيكل الحصة: سطح الجلسة الداكن نفسه (`data-surface="session"`) بشريطه العلوي وعموده، لا رأس الموقع ولا تذييله.
   الشريط: فراغ الحالة ثم عنوان الحصة في الوسط ثم زرّا الواتساب والخروج عند النهاية؛ والعمود هو عمود شاشة ما قبل
   البدء (الفصل · العنوان · المدة · لغة الشرح · «افتح الحصة») بأبعادها. كتل `bg-surface` لا `bg-tint-aubergine`:
   فوق السطح الداكن تلك فاتحة صارخة. */
export default function Loading() {
  const block = "rounded-md bg-surface motion-safe:animate-pulse";
  return (
    <div data-theme="dark" data-surface="session" className="relative flex h-dvh flex-col bg-ground text-ink">
      <LoadingStatus />
      <div aria-hidden="true" className="flex shrink-0 items-center justify-between gap-3 px-3 py-1 md:px-4">
        <div className="w-22" />
        <div className={`h-3 w-40 ${block}`} />
        <div className="flex">
          <div className={`h-11 w-11 rounded-pill pointer-fine:md:h-8 pointer-fine:md:w-8 ${block}`} />
          <div className={`h-11 w-11 rounded-pill pointer-fine:md:h-8 pointer-fine:md:w-8 ${block}`} />
        </div>
      </div>
      <main aria-hidden="true" className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col px-5 py-8 md:justify-center md:py-10">
        <div className={`h-4 w-16 ${block}`} />
        <div className={`mt-2 h-10 w-3/4 ${block}`} />
        <div className={`mt-4 h-5 w-24 ${block}`} />
        <div className={`mt-5 h-11 w-52 rounded-pill ${block}`} />
        <div className={`mt-auto h-12 w-full rounded-pill md:mt-12 md:w-40 ${block}`} />
      </main>
    </div>
  );
}
