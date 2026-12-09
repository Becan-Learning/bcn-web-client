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
import { markHandled, readOrNull } from "@/lib/auth/backend-outage";
import { accountReturnPath } from "@/lib/auth/next-path";
import { getAllowance } from "@/lib/allowance/server";
import { minutesLeft, nearlyOut, startDecision } from "@/lib/allowance/rules";
import { usedUpQuota } from "@/lib/allowance/presentation";
import { SessionComingSoon, SessionUsedUp } from "@/components/session/session-start";
import { availableLanguages } from "@/components/session/explanation-language";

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

/* معرّف مقرر بصيغة الخادم (`catalog.controller`): لا يُبنى منه مسار على الشبكة قبل أن يُثبته الخادم إلا إن وافقها. */
const COURSE_ID = /^[a-z0-9][a-z0-9_-]{0,79}$/;

async function startBaseContentCheck(code: string, n: string): Promise<boolean | null> {
  if (!COURSE_ID.test(code) || !/^[1-9]\d{0,3}$/.test(n)) return null;
  return hasBaseContent(contentCdnUrl(), code, Number(n));
}

export default async function SessionPage(
  props: PageProps<"/[locale]/session/[code]/[n]">,
) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const { code, n } = await props.params;
  /* كل قراءة لا تتوقّف على جواب سابق تبدأ الآن معًا ثم تُنتظر بالترتيب الذي يحتاجه القرار (تحت): الدخول والمقرر
     والتسجيلات والحدود لا يعتمد بعضها على بعض، وفحص ملف القاعدة على الشبكة (HEAD، حتى 3 ثوانٍ) لا يحتاج إلا
     معرّف المقرر ورقم الفصل وهما في الرابط. `markHandled`: قراءة بدأت ولم يصل إليها `await` (لأن فرع سابق حوّل أو رمى)
     لا يظهر رفضها «unhandled rejection». */
  const accountRead = markHandled(requireAccount(locale, accountReturnPath(`/session/${code}/${n}`, await props.searchParams)));
  const courseRead = markHandled(getCourse(code));
  const enrollmentsRead = markHandled(getEnrollments());
  const allowanceRead = markHandled(getAllowance());
  const baseRead = markHandled(startBaseContentCheck(code, n));

  /* أولًا غير المسجَّل: يُحوَّل إلى الدخول مهما كان ما سواه. وانقطاع الخادم هنا يرمي لا يحوّل. */
  const { user } = await accountRead;

  /* ثم المقرر: غير موجود ← 404، وانقطاع الخادم ← شاشة الخطأ لا 404. */
  const course = readOrNull(await courseRead) ?? notFound();
  const chapter = course.chapters.find((c) => String(c.number) === n);
  if (!chapter) notFound();

  /* الحدود تعذّرها يُبقي سلوك البدء (الخادم يفرض الحدّ). أما التسجيلات فانقطاعها يرمي: لا يُقرأ «غير مسجَّل»
     فيُخرَج الطالب من حصته إلى صفحة المقرر. */
  const allowanceResult = await allowanceRead;
  const enrolledIn = readOrNull(await enrollmentsRead) ?? [];
  const allowance = allowanceResult.ok ? allowanceResult.data : null;
  const decision = startDecision({
    allowance,
    enrolled: enrolledIn.some((e) => e.course.id === course.id),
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

  /* فصل منشور لا يتيح قاعدة بأي لغة (إتاحته `{}`، ADR 0019) أو بلا محتوى قاعدة على الشبكة: «قريبًا»، ولا تُفتح له حصة (architecture §11).
     الخادم هو من يقرّر ما يُتاح؛ الصفحة لا تسأل الشبكة عن لغة ولا وتيرة */
  const languages = availableLanguages(chapter.availability);
  const cdn = contentCdnUrl();
  /* الفحص بدأ مع غيره بمعرّف الرابط؛ إن لم يبدأ (معرّف غريب) أو اختلف عنه معرّف المقرر الراجع يُجرى بالمعرّف الصحيح. */
  const speculated = languages && course.id === code ? await baseRead : null;
  if (!languages || !(speculated ?? await hasBaseContent(cdn, course.id, chapter.number))) {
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
      languages={languages}
      origins={{ json: contentCdnDirect() ? cdn : "/cdn", media: cdn }}
      minutesRemaining={allowance && nearlyOut(allowance) ? minutesLeft(allowance) : null}
    />
  );
}
