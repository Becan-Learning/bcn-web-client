"use client";

import { useTranslations, useLocale, useFormatter } from "next-intl";
import { localize } from "@/i18n/localized";

import { useRef, useState, useTransition } from "react";
import { Dialog } from "radix-ui";
import { PrimaryButton } from "@/components/becan/kit";
import { removeEnrollment } from "./enrollment-mutation";
import { Link, useRouter } from "@/i18n/navigation";
import { ArrowForward, LockIcon } from "@/components/becan/icons";
import { SubjectIcon } from "@/components/becan/subject-icon";
import type { Chapter, Course } from "@/lib/courses/schema";
import { TONES } from "@/lib/courses/presentation";
import { directionOf } from "@/i18n/direction";
import type { ChapterAccess } from "@/lib/allowance/rules";
import { plansHref } from "@/lib/plans/course-param";

/* The course page is browsable. A Chapter opens when the student's Plan opens it (its `access`, decided on the server by `chapterAccess`): there is no enroll step, and a locked
   Chapter leads to the plans page with this Course in the URL. */

const TABS = [
  { id: "chapters", label: "chapters", ready: true },
  { id: "checks", label: "checks", ready: false },
  { id: "sources", label: "sources", ready: false },
] as const;

/* A guest has no Plan to read: the chapters lead to sign-up and back to this course. */
export type ViewState = "guest" | "student";

/* The chapter cards are dark. The palette has no dark amber or walnut that
   works as a fill carrying text, so the two available families are eggplant and olive.
   Two alternating colors within each family give a rhythm without leaving the family. */
const SKINS = {
  purple: {
    fills: ["bg-aubergine-base", "bg-aubergine-deep"],
    meta: "text-aubergine-tint",
    arrow: "border-aubergine-soft text-on-dominant",
  },
  olive: {
    fills: ["bg-olive-dark", "bg-olive-deep"],
    meta: "text-olive-soft",
    arrow: "border-olive-soft text-on-dominant",
  },
} as const;

const skinOf = (tone: Course["tone"]) =>
  tone === "olive" || tone === "oliveDark" ? SKINS.olive : SKINS.purple;

function ChapterCard({
  chapter,
  course,
  state,
  access,
  joinHref,
}: {
  chapter: Chapter;
  course: Course;
  state: ViewState;
  /** For a student: what their Plan does with this Chapter. A guest has none */
  access: ChapterAccess | undefined;
  joinHref: string;
}) {
  const t = useTranslations("Course");
  const locale = useLocale();
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const skin = skinOf(course.tone);
  const fill = skin.fills[(chapter.number - 1) % skin.fills.length];
  /* An unpublished chapter is "coming soon" with no action, except for the unlimited account: it opens it with an "unpublished" badge. */
  const opensUnpublished = !chapter.published && access === "open";
  const opens = chapter.published || opensUnpublished;

  return (
    <li
      id={`ch-${chapter.number}`}
      data-theme="dark"
      className={`group relative flex scroll-mt-6 flex-col overflow-hidden rounded-xl p-4 shadow-soft transition-transform duration-200 ${fill} ${
        opens
          ? "hover:-translate-y-1.5 hover:shadow-lift"
          : "opacity-45"
      }`}
    >
      {/* The chapter number as a stamp filling the card — behind the content with slight transparency
          so it does not compete with the text despite its size */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-5 start-3 z-0 font-display text-[8rem] leading-none font-bold text-on-dominant opacity-[0.14] transition-opacity duration-200 select-none group-hover:opacity-25"
      >
        {number(chapter.number)}
      </span>

      <div className="relative z-10">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="font-display text-lg font-semibold text-on-dominant">
            {localize(chapter.title, locale)}
          </h3>
          {chapter.published ? chapter.free ? (
            <span className={`rounded-pill border px-2 py-0.5 text-[11px] font-semibold ${skin.arrow}`}>{t("free")}</span>
          ) : null : opensUnpublished ? (
            <span className={`rounded-pill border border-dashed px-2 py-0.5 text-[11px] font-semibold ${skin.arrow}`}>{t("unpublished")}</span>
          ) : null}
        </div>

        <p className={`mt-1 text-sm ${skin.meta}`}>
          {t("minutes", { count: chapter.minutes, countLabel: number(chapter.minutes) })}
          {" · "}
          {t("lessons", { count: chapter.lessonCount, countLabel: number(chapter.lessonCount) })}
        </p>
      </div>

      <div className="relative z-10 mt-auto flex justify-end pt-4">
        {!opens ? (
          <span className={`rounded-pill border px-4 py-2 text-xs font-semibold ${skin.arrow}`}>{t("soon")}</span>
        ) : state === "guest" ? (
          <Link href={joinHref} className={`inline-flex min-h-11 items-center gap-2 rounded-pill border px-5 font-semibold ${skin.arrow}`}>{t("joinToStart")}</Link>
        ) : access === "locked" ? (
          <Link href={plansHref(course.id)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-pill border px-5 font-semibold transition-colors hover:bg-pressable hover:text-on-pressable ${skin.arrow}`}>
            <LockIcon className="h-4 w-4" />{t("unlock")}
          </Link>
        ) : (
          <Link href={`/session/${course.id}/${chapter.number}`}
            className={`inline-flex min-h-11 items-center gap-2 rounded-pill border px-5 font-semibold transition-colors hover:bg-pressable hover:text-on-pressable ${skin.arrow}`}>
            {t("start")}<ArrowForward />
          </Link>
        )}
      </div>
    </li>
  );
}

export function CourseView({
  course,
  chapters,
  state,
  held,
  access,
}: {
  course: Course;
  chapters: Chapter[];
  state: ViewState;
  /** The student holds this Course in their courses (a Session opened in it adds it); only then can they remove it. False when the read failed */
  held: boolean;
  /** Per Chapter number: what the student's Plan does with it. Empty for a guest */
  access: Record<number, ChapterAccess>;
}) {
  const t = useTranslations("Course");
  const locale = useLocale();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("chapters");
  const tone = TONES[course.tone];
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const joinHref = `/join?course=${encodeURIComponent(localize(course.name, locale))}&next=${encodeURIComponent(`/c/${course.id}`)}`;

  const remove = () => {
    if (pending) return;
    setError(false);
    startTransition(async () => {
      try {
        await removeEnrollment(course.id, () => router.refresh(), () => router.push(`/sign-in?${new URLSearchParams({ next: `/c/${course.id}` })}`));
        setConfirmOpen(false);
      } catch {
        setError(true);
      }
    });
  };

  return (
    <>
      {/* ————— Header ————— */}
      <div className="flex items-start gap-4">
        <span
          className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-xl md:h-20 md:w-20 ${tone.card}`}
        >
          <SubjectIcon
            icon={course.icon}
            className={`h-9 w-9 md:h-11 md:w-11 ${course.tone === "deep" ? "text-aubergine-tint" : tone.icon}`}
          />
        </span>

        <div className="min-w-0">
          <h1 className="font-display text-3xl leading-tight font-bold text-ink md:text-5xl">
            {localize(course.name, locale)} ·{" "}
            <span dir="ltr" className="text-ink-2">
              {course.code}
            </span>
          </h1>
          <p className="mt-2 text-ink-2">
            {t("courseSummary", { university: localize(course.institution.name, locale), count: course.publishedChapterCount, countLabel: format.number(course.publishedChapterCount, { numberingSystem: "latn" }) })}
          </p>
        </div>
      </div>

      {state === "guest" || held ? (
        <div className="mt-6">
          {state === "guest" ? (
            <PrimaryButton href={joinHref}>{t("joinToStart")}</PrimaryButton>
          ) : (
            <Dialog.Root open={confirmOpen} onOpenChange={setConfirmOpen}>
              <Dialog.Trigger asChild>
                <button type="button" disabled={pending} className="inline-flex min-h-11 items-center rounded-pill border border-line px-5 font-semibold text-ink disabled:opacity-60">{t("unenroll")}</button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-40 bg-ground/80" />
                <Dialog.Content dir={directionOf(locale)} data-theme="light"
                  onOpenAutoFocus={(event) => { event.preventDefault(); cancelRef.current?.focus(); }}
                  className="fixed top-1/2 start-1/2 z-50 w-[calc(100%_-_2rem)] max-w-md -translate-y-1/2 rounded-xl border border-line bg-surface p-6 ltr:-translate-x-1/2 rtl:translate-x-1/2">
                  <Dialog.Title className="font-display text-2xl font-bold text-ink">{t("unenrollTitle")}</Dialog.Title>
                  <Dialog.Description className="mt-3 leading-base text-ink-2">{t("unenrollBody", { course: localize(course.name, locale) })}</Dialog.Description>
                  {error ? <p role="alert" className="mt-4 text-error">{t("unenrollError")}</p> : null}
                  <div className="mt-6 flex flex-wrap gap-3">
                    <PrimaryButton type="button" disabled={pending} onClick={remove}>{t(pending ? "unenrolling" : "unenrollConfirm")}</PrimaryButton>
                    <Dialog.Close asChild>
                      <button type="button" ref={cancelRef} className="inline-flex min-h-11 items-center rounded-pill border border-line px-5 font-semibold text-ink">{t("unenrollCancel")}</button>
                    </Dialog.Close>
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          )}
        </div>
      ) : null}

      {/* ————— Tabs ————— */}
      <div
        role="tablist"
        aria-label={t("content")}
        className="mt-9 flex gap-1 overflow-x-auto border-b border-line"
      >
        {TABS.map((item) => {
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              role="tab"
              type="button"
              id={`tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`panel-${item.id}`}
              disabled={!item.ready}
              onClick={() => item.ready && setTab(item.id)}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-4 font-semibold whitespace-nowrap ${
                selected
                  ? "border-pressable text-ink"
                  : "border-transparent text-ink-2"
              } ${item.ready ? "" : "opacity-60"}`}
            >
              {t(item.label)}
              {item.ready ? null : (
                <span className="rounded-pill border border-ink-3 px-2 py-0.5 text-[11px] font-semibold">
                  {t("soon")}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id="panel-chapters"
        aria-labelledby="tab-chapters"
        className="mt-6"
      >
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {chapters.map((ch) => (
            <ChapterCard
              key={ch.number}
              chapter={ch}
              course={course}
              state={state}
              access={access[ch.number]}
              joinHref={joinHref}
            />
          ))}
        </ul>
      </div>
    </>
  );
}
