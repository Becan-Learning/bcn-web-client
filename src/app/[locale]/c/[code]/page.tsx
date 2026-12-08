import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { localize } from "@/i18n/localized";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourseView, type ViewState } from "./course-view";
import { getCourse, getEnrollments } from "@/lib/auth/courses";
import { getAllowance } from "@/lib/allowance/server";
import { slotsFull, startDecision } from "@/lib/allowance/rules";
import { usedUpQuota } from "@/lib/allowance/presentation";
import { getAccount, requestHasSessionCookie } from "@/lib/auth/session";
import { isOutage, markHandled, readOrNull } from "@/lib/auth/backend-outage";
import { PageShell, Section, SiteHeader } from "@/components/becan/kit";

export async function generateMetadata(
  props: PageProps<"/[locale]/c/[code]">,
): Promise<Metadata> {
  const { code, locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Course" });
  const result = await getCourse(code);
  /* الانقطاع لا يُسمّى «غير موجود»: عنوان التخطيط العام، والصفحة تعرض شاشة الخطأ. */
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
  /* كل ما لا يتوقّف على جواب سابق يبدأ معًا: المقرر والحساب، وقراءتا الطالب لمن معه كوكي (لا ينتظران الحساب،
     وإن تبيّن أنه غير مسجَّل أُهملتا). الزائر بلا كوكي لا يطلب شيئًا منها. */
  const courseRead = getCourse(code);
  const hasCookie = await requestHasSessionCookie();
  const accountRead = markHandled(getAccount());
  const studentRead = hasCookie ? markHandled(Promise.all([getEnrollments(), getAllowance()])) : null;

  /* غير موجود (404 من الخادم) ← 404؛ انقطاع الخادم ← شاشة الخطأ (`readOrNull` يرمي). */
  const course = readOrNull(await courseRead) ?? notFound();
  const account = await accountRead;
  /* الحدود مع التسجيلات: الحساب المسجَّل يحتاجها بعد الحصة (كتلة الحدود المستنفدة)، وغير المسجَّل ليعرف أهو غير محدود. */
  const [enrollments, allowance] = account && studentRead ? await studentRead : [null, null];
  const enrollmentError = enrollments !== null && !enrollments.ok;
  const baseState: ViewState = !account ? "guest" : enrollments?.ok && enrollments.data.some((e) => e.course.id === course.id) ? "enrolled" : "new";

  /* الحساب غير المحدود يبدأ أي فصل دون تسجيل، والفصل غير المنشور أيضًا ليُختبر قبل نشره. */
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

  /* كتلة الحدود المستنفدة لمن يملك حصةً هنا (كانت في ملخّص الحصة). */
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
