import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { localize } from "@/i18n/localized";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourseView, type ViewState } from "./course-view";
import { getCourse, getEnrollments } from "@/lib/courses/server";
import { getAllowance } from "@/lib/allowance/server";
import { chapterAccess } from "@/lib/allowance/rules";
import { getAccount, requestHasSessionCookie } from "@/lib/auth/session";
import { isOutage, markHandled, readOrNull } from "@/lib/backend/backend-outage";
import { PageShell, Section, SiteHeader } from "@/components/becan/kit";

export async function generateMetadata(
  props: PageProps<"/[locale]/c/[code]">,
): Promise<Metadata> {
  const { code, locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Course" });
  const result = await getCourse(code);
  /* An outage is not called "not found": the title is the generic layout one, and the page shows the error screen. */
  if (!result.ok) return isOutage(result) ? {} : { title: t("notFoundTitle") };
  const course = result.data;
  const format = await getFormatter({ locale });
  return {
    title: t("metadataTitle", { course: localize(course.name, locale) }),
    description: t("metadataDescription", { university: localize(course.institution.name, locale), count: course.publishedChapterCount, countLabel: format.number(course.publishedChapterCount, { numberingSystem: "latn" }) }),
  };
}

export default async function CoursePage(props: PageProps<"/[locale]/c/[code]">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const { code } = await props.params;
  /* Everything that does not depend on an earlier answer starts together: the course and the account, and the two student reads for someone with a cookie (they do not wait for the account,
     and if it turns out there is no account they are discarded). A visitor without a cookie requests none of them. */
  const courseRead = getCourse(code);
  const hasCookie = await requestHasSessionCookie();
  const accountRead = markHandled(getAccount());
  const studentRead = hasCookie ? markHandled(Promise.all([getEnrollments(), getAllowance()])) : null;

  /* Not found (404 from the server) -> 404; server outage -> the error screen (`readOrNull` throws). */
  const course = readOrNull(await courseRead) ?? notFound();
  const account = await accountRead;
  /* A failed read of either is a deliberate degradation: with no enrollments there is no "remove" button, and with no Allowance `chapterAccess` leaves the refusal to the server (the session screen returns the student here). */
  const [enrollments, allowance] = account && studentRead ? await studentRead : [null, null];
  const state: ViewState = account ? "student" : "guest";
  const held = enrollments?.ok === true && enrollments.data.some((e) => e.course.id === course.id);
  const viewer = allowance?.ok ? allowance.data : null;
  const access = account
    ? Object.fromEntries(course.chapters.map((chapter) => [chapter.number, chapterAccess({ allowance: viewer, courseId: course.id, chapter })]))
    : {};

  return (
    <PageShell withFooter>
      <SiteHeader />

      <Section className="pt-10 pb-16 md:pt-14">
        <CourseView
          course={course}
          chapters={course.chapters}
          state={state}
          held={held}
          access={access}
        />
      </Section>
    </PageShell>
  );
}
