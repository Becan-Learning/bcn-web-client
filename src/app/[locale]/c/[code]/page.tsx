import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { localize } from "@/i18n/localized";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourseView, type ViewState } from "./course-view";
import { getCourse, getEnrollments } from "@/lib/courses/server";
import { getAllowance } from "@/lib/allowance/server";
import { slotsFull, startDecision } from "@/lib/allowance/rules";
import { usedUpQuota } from "@/lib/allowance/presentation";
import { getAccount, requestHasSessionCookie } from "@/lib/auth/session";
import { isOutage, markHandled, readOrNull } from "@/lib/backend/backend-outage";
import { Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";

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
     and if it turns out the student is not enrolled they are discarded). A visitor without a cookie requests none of them. */
  const courseRead = getCourse(code);
  const hasCookie = await requestHasSessionCookie();
  const accountRead = markHandled(getAccount());
  const studentRead = hasCookie ? markHandled(Promise.all([getEnrollments(), getAllowance()])) : null;

  /* Not found (404 from the server) -> 404; server outage -> the error screen (`readOrNull` throws). */
  const course = readOrNull(await courseRead) ?? notFound();
  const account = await accountRead;
  /* The limits with the enrollments: an enrolled account needs them after the session (the used-up limits block), and a non-enrolled one to know whether it is unlimited. */
  const [enrollments, allowance] = account && studentRead ? await studentRead : [null, null];
  const enrollmentError = enrollments !== null && !enrollments.ok;
  const baseState: ViewState = !account ? "guest" : enrollments?.ok && enrollments.data.some((e) => e.course.id === course.id) ? "enrolled" : "new";

  /* The unlimited account starts any chapter without enrollment, including an unpublished chapter so it can be tested before it is published. */
  const viewer = allowance?.ok ? allowance.data : null;
  const state: ViewState = baseState === "new"
    && startDecision({ allowance: viewer, enrolled: false, published: true }).ok
    ? "open"
    : baseState;
  const opensUnpublished = startDecision({ allowance: viewer, enrolled: false, published: false }).ok;
  const slotQuota = allowance?.ok && allowance.data.limits.enrollments !== null && enrollments?.ok && slotsFull(allowance.data, enrollments.data, course.id)
    ? {
      limit: allowance.data.limits.enrollments,
      courses: enrollments.data.map(({ course: held }) => ({ id: held.id, name: localize(held.name, locale) })),
    }
    : null;

  /* The used-up limits block for someone who has a session here (it used to be in the session summary). */
  const startsHere = state === "enrolled" || state === "open";
  const usedUp = startsHere ? usedUpQuota(allowance?.ok ? allowance.data : null) : null;

  return (
    <PageShell withFooter>
      <SiteHeader />

      <Section className="pt-10 pb-16 md:pt-14">
        <CourseView
          course={course}
          chapters={course.chapters}
          enrollmentError={enrollmentError}
          state={state}
          opensUnpublished={opensUnpublished}
          slotQuota={slotQuota}
          usedUp={usedUp}
        />
      </Section>
    </PageShell>
  );
}
