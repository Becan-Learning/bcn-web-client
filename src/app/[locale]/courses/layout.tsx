import { getCourses } from "@/lib/courses/server";
import { readOrThrow } from "@/lib/backend/backend-outage";
import { SegmentMessages } from "@/i18n/segment-messages";

/* The course list is the core of the page: if it cannot be read, that is settled here before `loading.tsx` starts streaming the skeleton, because the status code cannot change
   after streaming — otherwise the crawler would be answered with 200 on an error screen. Now it throws before any byte and returns 500 with the error screen. The page
   re-requests the same read (cached for five minutes), so on success there is no second request; a failed read is not cached, so there are two requests. */
export default async function CoursesLayout({ children, params }: LayoutProps<"/[locale]/courses">) {
  readOrThrow(await getCourses());
  const { locale } = await params;
  /* The segment's messages for the browser: `i18n/segments.ts`. */
  return <SegmentMessages scope="[locale]/courses" locale={locale}>{children}</SegmentMessages>;
}
