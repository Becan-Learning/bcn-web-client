import { localize } from "@/i18n/localized";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { SessionView } from "@/components/session/session-view";
import { getCourse, getEnrollments } from "@/lib/courses/server";
import { redirect } from "@/i18n/navigation";
import { contentCdnDirect, contentCdnUrl } from "@/lib/session/cdn-origin";
import { hasBaseContent } from "@/lib/session/content";
import { requireAccount } from "@/lib/auth/session";
import { markHandled, readOrNull } from "@/lib/backend/backend-outage";
import { accountReturnPath } from "@/lib/auth/next-path";
import { getAllowance } from "@/lib/allowance/server";
import { minutesLeft, nearlyOut, startDecision } from "@/lib/allowance/rules";
import { usedUpQuota } from "@/lib/allowance/presentation";
import { SessionComingSoon, SessionUsedUp } from "@/components/session/session-start";
import { availableLanguages } from "@/components/session/explanation-language";

/* `viewport-fit=cover`: the session screen extends under the notch and the gesture bar, so the `env(safe-area-inset-*)` values it pads with (the top
   and bottom bars and the full-screen board) become real numbers instead of zero. On this route only: the other pages do not pad with them, so they stay inside
   the safe area as the browser lays it out. */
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

/* A course id in the server's format (`catalog.controller`): no network path is built from it before the server confirms it unless it matches that format. */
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
  /* Every read that does not depend on an earlier answer starts now, together, and is then awaited in the order the decision needs (below): the sign-in, the course,
     the enrollments and the limits do not depend on each other, and the check of the Base file on the network (HEAD, up to 3 seconds) needs only
     the course id and the chapter number, which are in the URL. `markHandled`: a read that started and never reached its `await` (because an earlier branch redirected or threw)
     does not surface its rejection as an "unhandled rejection". */
  const accountRead = markHandled(requireAccount(locale, accountReturnPath(`/session/${code}/${n}`, await props.searchParams)));
  const courseRead = markHandled(getCourse(code));
  const enrollmentsRead = markHandled(getEnrollments());
  const allowanceRead = markHandled(getAllowance());
  const baseRead = markHandled(startBaseContentCheck(code, n));

  /* First the non-signed-in visitor: redirected to sign-in whatever else is true. And a server outage here throws, it does not redirect. */
  const { user } = await accountRead;

  /* Then the course: not found -> 404, and a server outage -> the error screen, not 404. */
  const course = readOrNull(await courseRead) ?? notFound();
  const chapter = course.chapters.find((c) => String(c.number) === n);
  if (!chapter) notFound();

  /* A failure to read the limits keeps the start behavior (the server enforces the limit). A failure to read the enrollments throws: it must not be read as "not enrolled"
     and so throw the student out of their session to the course page. */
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

  /* A published chapter that offers no Base content in any language (its availability is `{}`, ADR 0019) or has no Base content on the network: "coming soon", and no session is opened for it (architecture §11).
     The server decides what is available; the page does not ask the network about a language or a pace */
  const languages = availableLanguages(chapter.availability);
  const cdn = contentCdnUrl();
  /* The check started with the others using the URL's id; if it did not start (an odd id) or the returned course id differs from it, it runs with the correct id. */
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
