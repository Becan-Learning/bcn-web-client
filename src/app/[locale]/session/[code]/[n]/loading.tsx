import { LoadingStatus, Skeleton } from "@/components/becan/skeleton";

/* Skeleton of the session: the same dark session surface (`data-surface="session"`) with its top bar and column, not the site header or footer.
   The bar uses the same classes as `TopBar` before a session is opened (`top-bar.tsx`): exit at the start (a chevron on `compact`, a capsule with its text on
   `wide`), then the course and chapter, and support at the end (an icon, then a «مساعدة» capsule); and the column is the pre-start screen's column in
   `session-view.tsx` (chapter · title · duration · explanation language · «افتح الحصة») with its dimensions. Whoever changes one changes this with it.
   `Skeleton` blocks use the `surface` tone, not the default: on the dark surface the default is glaringly light. The `<main>` is visible to a screen reader (the page
   landmark exists while loading) and only its blocks are hidden. */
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
      {/* `overflow-hidden` and `shrink-0` blocks: when the height gets tight (landscape phone) the real column overflows its place instead of being squeezed, so this one does too */}
      <main className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-hidden px-5 py-8 md:justify-center md:py-10">
        {/* Each block with its margin equals the height of its real line (20 · 36 then 40 · the body line · 48 then 36 · 32 + 48), so each line starts where it will start.
            The duration line has the height of the body line (`1lh`): it differs between Arabic and English */}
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
