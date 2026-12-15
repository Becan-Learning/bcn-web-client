import { notFound } from "next/navigation";
import { getCourse } from "@/lib/courses/server";
import { readOrNull } from "@/lib/backend/backend-outage";
import { SegmentMessages } from "@/i18n/segment-messages";

/* Whether the course exists is settled here, before `loading.tsx` starts streaming the skeleton: once streaming
   has started the status code can no longer change, so an unknown course would have been answered with 200 (with `noindex`)
   even for the crawler. Here `notFound()` runs before any byte is sent, so a real 404 comes back, and a server outage
   throws before it and returns 500 with the error screen. The page re-requests the same read (cached for five minutes), so on success there is no second request; a failed read is not cached, so there are two requests. */
export default async function CourseLayout({ children, params }: LayoutProps<"/[locale]/c/[code]">) {
  const { code, locale } = await params;
  if (readOrNull(await getCourse(code)) === null) notFound();
  /* The segment's messages for the browser: `i18n/segments.ts`. */
  return <SegmentMessages scope="[locale]/c/[code]" locale={locale}>{children}</SegmentMessages>;
}
