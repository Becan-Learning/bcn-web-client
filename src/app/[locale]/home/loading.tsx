import { PageShell } from "@/components/becan/site-chrome";
import { LoadingStatus, Skeleton } from "@/components/becan/skeleton";

/* Skeleton of `/home`: the greeting and settings line, then the title and course cards, sized like `HomeView`. */
export default function Loading() {
  return (
    <PageShell>
      <LoadingStatus />
      <header className="mx-auto flex w-full max-w-page items-center justify-between gap-3 px-4 pt-5 pb-2 md:px-8 xl:px-10">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-11 w-11 shrink-0 rounded-pill" />
      </header>

      <main className="mx-auto w-full max-w-page px-4 pt-4 pb-16 md:px-8 xl:px-10">
        <Skeleton className="h-[2.375rem] w-48 md:h-[2.8125rem]" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="min-h-36 rounded-lg" />)}
        </div>
      </main>
    </PageShell>
  );
}
