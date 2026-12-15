import { Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { LoadingStatus, Skeleton } from "@/components/becan/skeleton";

/* Skeleton of the course page: header, primary button, tabs and chapter cards, sized like `CourseView`. */
export default function Loading() {
  return (
    <PageShell withFooter>
      <SiteHeader />
      <LoadingStatus />

      <Section className="pt-10 pb-16 md:pt-14">
        <div className="flex items-start gap-4">
          <Skeleton className="h-16 w-16 shrink-0 rounded-xl md:h-20 md:w-20" />
          <div className="min-w-0 flex-1">
            {/* The title takes two lines on mobile and one line from md up */}
            <Skeleton className="h-[4.7rem] w-3/4 max-w-md md:h-15" />
            <Skeleton className="mt-2 h-6 w-1/2 max-w-xs" />
          </div>
        </div>

        <Skeleton className="mt-6 h-14 w-44 rounded-pill" />

        <div className="mt-9 flex gap-1 border-b border-line">
          {["w-24", "w-32", "w-24"].map((width, i) => <Skeleton key={i} className={`mb-px h-11 ${width} rounded-b-none`} />)}
        </div>
        <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
        </div>
      </Section>
    </PageShell>
  );
}
