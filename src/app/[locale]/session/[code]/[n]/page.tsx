import { localize } from "@/i18n/localized";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { SessionView } from "@/components/session/session-view";
import { getCourse, getEnrollments } from "@/lib/auth/courses";
import { redirect } from "@/i18n/navigation";
import { contentCdnDirect, contentCdnUrl } from "@/lib/session/cdn-origin";
import { hasBaseContent } from "@/lib/session/content";
import { requireAccount } from "@/lib/auth/session";
import { accountReturnPath } from "@/lib/auth/next-path";
import { getAllowance } from "@/lib/allowance/server";
import { minutesLeft, nearlyOut, startDecision } from "@/lib/allowance/rules";
import { usedUpQuota } from "@/lib/allowance/presentation";
import { SessionComingSoon, SessionUsedUp } from "@/components/session/session-start";

/* `viewport-fit=cover`: شاشة الحصة تمتدّ تحت الحافة المحزّزة وشريط الإيماءات، فتصير `env(safe-area-inset-*)` التي تحشو بها (الشريط
   العلوي والسفلي والسبورة بملء الشاشة) أرقامًا حقيقية بدل الصفر. على هذا المسار وحده: بقية الصفحات لا تحشو بها، فتبقى داخل
   المنطقة الآمنة كما يضعها المتصفح. */
export const viewport: Viewport = {
  viewportFit: "cover",
};

export async function generateMetadata(
  props: PageProps<"/[locale]/session/[code]/[n]">,
): Promise<Metadata> {
  const { code, n, locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Session" });
  const result = await getCourse(code);
  const course = result.ok ? result.data : null;
  const chapter = course?.chapters.find((c) => String(c.number) === n);
  if (!course || !chapter) return { title: t("metadataFallback")};
  return { title: t("metadata", { chapter: localize(chapter.title, locale), course: localize(course.name, locale) }) };
}

export default async function SessionPage(
  props: PageProps<"/[locale]/session/[code]/[n]">,
) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const { code, n } = await props.params;
  const { user } = await requireAccount(locale, accountReturnPath(`/session/${code}/${n}`, await props.searchParams));

  const [result, enrollments, allowanceResult] = await Promise.all([getCourse(code), getEnrollments(), getAllowance()]);
  if (!result.ok) notFound();
  const course = result.data;
  const chapter = course.chapters.find((c) => String(c.number) === n);
  if (!chapter) notFound();

  const allowance = allowanceResult.ok ? allowanceResult.data : null;
  const decision = startDecision({
    allowance,
    enrolled: enrollments.ok && enrollments.data.some((e) => e.course.id === course.id),
    published: chapter.published,
  });
  if (!decision.ok) {
    if (decision.reason === "unpublished") notFound();
    if (decision.reason === "not-enrolled") return redirect({ locale, href: `/c/${course.id}` });
    const quota = usedUpQuota(allowance);
    if (quota) {
      return <SessionUsedUp
        courseName={localize(course.name, locale)}
        courseSlug={course.id}
        chapterNo={chapter.number}
        chapterTitle={localize(chapter.title, locale)}
        quota={quota}
      />;
    }
  }

  /* فصل منشور بلا محتوى قاعدة على الشبكة: «قريبًا»، ولا تُفتح له حصة (architecture §11) */
  const cdn = contentCdnUrl();
  if (!(await hasBaseContent(cdn, course.id, chapter.number))) {
    return <SessionComingSoon
      courseName={localize(course.name, locale)}
      courseSlug={course.id}
      chapterNo={chapter.number}
      chapterTitle={localize(chapter.title, locale)}
    />;
  }

  return (
    <SessionView
      accountId={user.id}
      courseName={localize(course.name, locale)}
      courseSlug={course.id}
      chapterNo={chapter.number}
      chapterTitle={localize(chapter.title, locale)}
      minutes={chapter.minutes}
      origins={{ json: contentCdnDirect() ? cdn : "/cdn", media: cdn }}
      minutesRemaining={allowance && nearlyOut(allowance) ? minutesLeft(allowance) : null}
    />
  );
}
