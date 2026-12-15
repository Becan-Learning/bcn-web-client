import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { LoadingStatus, Skeleton } from "@/components/becan/skeleton";

/* Skeleton of `/courses`: the search section, then the card grid, sized like `Finder` and `CourseCard`. */
export default function Loading() {
  return (
    <PageShell withFooter>
      <SiteHeader />
      <LoadingStatus />

      <section className="mx-auto w-full max-w-page px-4 pt-12 pb-8 md:px-8 md:pt-20 xl:px-10">
        <Skeleton className="h-5 w-24" />
        {/* The row height is the real title height (three lines on mobile, two from md up), not the face height */}
        <div className="mt-3 flex min-h-30 items-center gap-4 md:min-h-[5.625rem]">
          <Skeleton className="h-16 w-24 shrink-0 rounded-xl md:h-20 md:w-32 xl:w-36" />
          <Skeleton className="h-12 w-3/5 max-w-lg md:h-16" />
        </div>
        <Skeleton className="mt-9 h-16 max-w-measure rounded-xl" />
        <div className="mt-4 max-w-measure">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="mt-2 h-14 rounded-xl" />
        </div>
      </section>

      <section className="mx-auto w-full max-w-page px-4 pb-16 md:px-8 xl:px-10">
        <Skeleton className="h-5 w-28" />
        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="min-h-36 rounded-lg" />)}
        </div>
      </section>
    </PageShell>
  );
}
