import { Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { LoadingStatus, Skeleton } from "@/components/becan/skeleton";

/* Skeleton of the settings sections that read data (account, subscription and delete): the `SettingsShell` shell with its side column
   on desktop, and a title and card in the body. Each of those sections re-exports it from its `loading.tsx`. */
export function SettingsSkeleton() {
  return (
    <PageShell>
      <SiteHeader />
      <LoadingStatus />

      <Section className="pt-8 pb-16 md:pt-12">
        <Skeleton className="h-11 w-28 md:hidden" />

        <div className="md:grid md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10">
          <div className="hidden md:block">
            <Skeleton className="h-8 w-28" />
            <div className="mt-4 flex flex-col gap-1">
              {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-11" />)}
            </div>
          </div>

          <div className="mt-6 md:mt-0">
            <Skeleton className="h-[2.375rem] w-48 md:h-[2.8125rem]" />
            {/* The intro takes two lines on mobile and one line from md up */}
            <Skeleton className="mt-3 h-14 w-full max-w-measure md:h-7" />
            <Skeleton className="mt-8 h-[25rem] rounded-xl" />
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
