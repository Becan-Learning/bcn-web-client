import { LoadingStatus, Skeleton } from "@/components/becan/skeleton";

/* هيكل الحصة: سطح الجلسة الداكن نفسه (`data-surface="session"`) بشريطه العلوي وعموده، لا رأس الموقع ولا تذييله.
   الشريط بأصناف `TopBar` نفسها قبل أن تُفتح حصة (`top-bar.tsx`): الخروج في البداية (شيفرون على `compact`، كبسولة بنصّه على
   `wide`)، ثم المقرر والفصل، والدعم في النهاية (أيقونة، ثم كبسولة «مساعدة»)؛ والعمود هو عمود شاشة ما قبل البدء في
   `session-view.tsx` (الفصل · العنوان · المدة · لغة الشرح · «افتح الحصة») بأبعادها. من يغيّر أحدهما يغيّر هذا معه.
   كتل `Skeleton` بنبرة `surface` لا الافتراضية: فوق السطح الداكن تلك فاتحة صارخة. الـ`<main>` ظاهر لقارئ الشاشة (معلَم
   الصفحة قائم أثناء التحميل) وكتله وحدها مخفيّة. */
export default function Loading() {
  return (
    <div data-theme="dark" data-surface="session" className="relative flex h-dvh flex-col bg-ground text-ink">
      <LoadingStatus />
      <div className="flex shrink-0 items-center gap-1.5 pb-2 pe-3 ps-1.5 pt-[max(0.625rem,env(safe-area-inset-top))] compact:mx-auto compact:w-full compact:max-w-session-column wide:h-[4.25rem] wide:gap-4 wide:border-b wide:border-line wide:px-6 wide:py-0">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center wide:w-auto">
          <Skeleton tone="surface" className="h-5 w-5 wide:h-11 wide:w-36 wide:rounded-pill" />
        </div>
        <div className="flex min-w-0 flex-1 items-center wide:flex-none">
          <Skeleton tone="surface" className="h-3 w-40 wide:h-4 wide:w-56" />
        </div>
        <span className="hidden flex-1 wide:block" />
        <div className="flex h-11 w-11 shrink-0 items-center justify-center wide:w-auto">
          <Skeleton tone="surface" className="h-5 w-5 rounded-pill wide:h-11 wide:w-26" />
        </div>
      </div>
      {/* `overflow-hidden` والكتل `shrink-0`: حين يضيق الارتفاع (جوال أفقي) يتجاوز العمود الحقيقي مكانه ولا ينضغط، فكذلك هذا */}
      <main className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-hidden px-5 py-8 md:justify-center md:py-10">
        {/* كل كتلة بهامشها تساوي ارتفاع سطرها الحقيقي (20 · 36 ثم 40 · سطر المتن · 48 ثم 36 · 32 + 48)، فيبدأ كل سطر حيث سيبدأ.
            سطر المدة بارتفاع سطر المتن (`1lh`): يختلف بين العربية والإنجليزية */}
        <Skeleton tone="surface" className="my-0.5 h-4 w-16 shrink-0" />
        <Skeleton tone="surface" className="mt-2 h-9 w-3/4 shrink-0 md:h-10" />
        <div className="mt-4 flex h-[1lh] shrink-0 items-center">
          <Skeleton tone="surface" className="h-5 w-24" />
        </div>
        <Skeleton tone="surface" className="mt-5 h-12 w-52 shrink-0 rounded-pill md:h-9" />
        <Skeleton tone="surface" className="mt-auto h-12 w-full shrink-0 rounded-pill md:mt-16 md:w-36" />
      </main>
    </div>
  );
}
