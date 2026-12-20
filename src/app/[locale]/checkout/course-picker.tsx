"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ArrowForward, CheckIcon, SearchIcon } from "@/components/becan/icons";
import { FieldLabel, SelectField } from "@/components/becan/kit";
import { SubjectIcon } from "@/components/becan/subject-icon";
import { localize, type Localized } from "@/i18n/localized";
import { Link, useRouter } from "@/i18n/navigation";
import type { CouponRequest } from "@/lib/checkout/coupon";
import { TONES, type IconKey, type Tone } from "@/lib/courses/presentation";
import { arrangeCourses } from "@/lib/courses/search";
import { checkoutHref } from "@/lib/plans/course-param";

/* The Course choice of Single course, built to work with hundreds of Courses.

   - **A Course is chosen** (the student came from a locked Chapter, or picked one): one row card with its icon, name, code and university, and an outlined Change button.
   - **No Course yet, or Change pressed**: the picker, inline (never a popover: it has to work above a phone's keyboard). A search field filters as the student types by the name in either language and by the code
     with or without the space (`lib/courses/search.ts`, the same matching as `/courses`); a university filter appears when the list has more than one university and starts on the student's own; the student's own
     Courses come first under "Your courses". The list is bounded: a few rows, a line saying how many match, and "Show more" in small steps up to a ceiling, after which the student narrows by typing.
   - **Choosing** reloads the page's own URL with `course=<id>`: the quote (the price, the publishable key) is read on the server for exactly that Course, and the form is built from it, so a student who changes the Course
     never pays against another Course's quote. The discount code in the URL goes along.

   Focus: Change moves it to the search field, and a choice moves it to Change on the new Course card. */

export type CourseOption = {
  id: string;
  code: string;
  name: Localized;
  institution: { id: string; name: Localized };
  icon: IconKey;
  tone: Tone;
};

const FIRST_ROWS = 6;
const MORE_ROWS = 6;
const MOST_ROWS = 30;

function CourseFacts({ course, children }: { course: CourseOption; children?: ReactNode }) {
  const locale = useLocale();
  const tone = TONES[course.tone];
  return (
    <>
      <span aria-hidden="true" className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border ${tone.card}`}>
        <SubjectIcon icon={course.icon} className={`h-6 w-6 ${tone.icon}`} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{localize(course.name, locale)}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
          <span dir="ltr" className="rounded-pill border border-line px-2 py-0.5 text-xs font-semibold">{course.code}</span>
          <span>{localize(course.institution.name, locale)}</span>
        </span>
      </span>
      {children}
    </>
  );
}

export function CoursePicker({
  planId,
  courses,
  courseId,
  coupon = {},
  institutionId = null,
  ownCourseIds = [],
}: {
  planId: string;
  courses: CourseOption[];
  courseId: string | null;
  coupon?: CouponRequest;
  /** The student's own university (`account.institutionId`) */
  institutionId?: string | null;
  /** The Courses the student already has (what `/home` lists); empty when they could not be read */
  ownCourseIds?: string[];
}) {
  const t = useTranslations("Checkout");
  const locale = useLocale();
  const format = useFormatter();
  const uid = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [choosing, setChoosing] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(FIRST_ROWS);

  const universities = useMemo(() => {
    const seen = new Map<string, Localized>();
    for (const course of courses) if (!seen.has(course.institution.id)) seen.set(course.institution.id, course.institution.name);
    return [...seen].map(([id, name]) => ({ id, name }));
  }, [courses]);
  const [university, setUniversity] = useState(universities.some((u) => u.id === institutionId) ? institutionId! : "all");

  /* "Change" is pressed for one Course: when the page comes back with another, the picker is closed again without any effect to reset it. */
  const [changingFor, setChangingFor] = useState<string | null | undefined>(undefined);
  const changing = courseId !== null && changingFor === courseId;
  const search = useRef<HTMLInputElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  const chose = useRef(false);
  useEffect(() => {
    if (changing) search.current?.focus();
  }, [changing]);
  useEffect(() => {
    if (courseId && chose.current) {
      chose.current = false;
      change.current?.focus();
    }
  }, [courseId]);

  const ownIds = useMemo(() => new Set(ownCourseIds), [ownCourseIds]);
  const { own, rest } = useMemo(
    () => arrangeCourses(courses, { query, institutionId: university === "all" ? null : university, ownIds }),
    [courses, query, university, ownIds],
  );

  if (courses.length === 0) {
    return <p className="rounded-xl border border-warmth bg-tint-amber p-5 leading-base text-ink-2">{t("noCourses")}</p>;
  }

  const chosen = courses.find((course) => course.id === courseId) ?? null;
  if (chosen && !changing) {
    return (
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface p-4 shadow-soft">
        <span className="sr-only">{t("picker.chosen")}: </span>
        <div className="flex min-w-[15rem] flex-1 items-center gap-4"><CourseFacts course={chosen} /></div>
        <button
          ref={change}
          type="button"
          aria-label={t("picker.changeLabel", { course: localize(chosen.name, locale) })}
          onClick={() => setChangingFor(chosen.id)}
          className="inline-flex min-h-11 items-center rounded-pill border border-aubergine-deep px-5 font-semibold text-ink hover:bg-surface-2"
        >
          {t("picker.change")}
        </button>
      </div>
    );
  }

  const total = own.length + rest.length;
  const shown = [...own, ...rest].slice(0, limit);
  const shownOwn = shown.filter((course) => ownIds.has(course.id));
  const shownRest = shown.filter((course) => !ownIds.has(course.id));
  /* Close the picker and keep the Course that is chosen: nothing to reload, and the focus goes back to Change. */
  const keep = () => {
    setChangingFor(undefined);
    requestAnimationFrame(() => change.current?.focus());
  };
  const choose = (course: CourseOption) => {
    if (course.id === courseId) {
      keep();
      return;
    }
    chose.current = true;
    setChoosing(course.id);
    startTransition(() => router.replace(checkoutHref(planId, course.id, coupon), { scroll: false }));
  };
  const count = format.number(total, { numberingSystem: "latn" });

  const row = (course: CourseOption) => {
    const loading = pending && choosing === course.id;
    return (
      <li key={course.id}>
        <button
          type="button"
          disabled={pending}
          aria-current={course.id === courseId ? "true" : undefined}
          aria-busy={loading || undefined}
          onClick={() => choose(course)}
          className={`flex min-h-[4.5rem] w-full items-center gap-4 rounded-xl border bg-surface p-3 text-start hover:bg-surface-2 disabled:cursor-wait ${loading || course.id === courseId ? "border-aubergine-deep" : "border-line"}`}
        >
          <CourseFacts course={course}>
            {loading ? (
              <span role="status" className="shrink-0 text-sm font-semibold text-ink-2">{t("picker.opening")}</span>
            ) : course.id === courseId ? (
              <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-ink"><CheckIcon className="h-4 w-4" />{t("picker.current")}</span>
            ) : null}
          </CourseFacts>
        </button>
      </li>
    );
  };
  const group = (key: string, label: string | null, list: CourseOption[]) =>
    list.length === 0 ? null : (
      <div>
        {label ? <p id={`${uid}-${key}`} className="mb-2 text-sm font-semibold text-ink-2">{label}</p> : null}
        <ul aria-labelledby={label ? `${uid}-${key}` : undefined} className="flex flex-col gap-2">{list.map(row)}</ul>
      </div>
    );

  return (
    <div aria-busy={pending} className="flex flex-col gap-4">
      {/* After Change the student can always go back to the Course they had, whatever the search, the filter or the row limit hide. */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 basis-60">
          <label htmlFor={`${uid}-search`} className="sr-only">{t("picker.searchLabel")}</label>
          <span className="pointer-events-none absolute inset-y-0 start-4 flex items-center text-ink-2"><SearchIcon className="h-5 w-5" /></span>
          <input
            ref={search}
            id={`${uid}-search`}
            type="search"
            dir="auto"
            autoComplete="off"
            enterKeyHint="search"
            value={query}
            placeholder={t("picker.searchPlaceholder")}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(FIRST_ROWS);
            }}
            className="h-14 w-full rounded-xl border border-aubergine-deep bg-surface ps-12 pe-4 text-ink shadow-soft placeholder:text-ink-2"
          />
        </div>
        {changing && chosen ? (
          <button
            type="button"
            disabled={pending}
            onClick={keep}
            className="inline-flex h-14 max-w-full items-center rounded-pill border border-aubergine-deep px-5 font-semibold text-ink hover:bg-surface-2 disabled:cursor-wait disabled:opacity-60"
          >
            <span className="truncate">{t("picker.keep", { course: localize(chosen.name, locale) })}</span>
          </button>
        ) : null}
      </div>

      {universities.length > 1 ? (
        <div>
          <FieldLabel htmlFor={`${uid}-university`}>{t("picker.university")}</FieldLabel>
          <SelectField
            id={`${uid}-university`}
            value={university}
            onChange={(event) => {
              setUniversity(event.target.value);
              setLimit(FIRST_ROWS);
            }}
          >
            <option value="all">{t("picker.allUniversities")}</option>
            {universities.map((u) => (
              <option key={u.id} value={u.id}>{localize(u.name, locale)}</option>
            ))}
          </SelectField>
        </div>
      ) : null}

      {total === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="font-semibold text-ink">{t.rich("picker.noMatch", { query: query.trim(), q: (chunks) => <bdi dir="auto">{chunks}</bdi> })}</p>
          <p className="mt-1 text-ink-2">{t("picker.noMatchBody")}</p>
          <Link href="/request" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-pill border border-aubergine-deep px-5 font-semibold text-ink hover:bg-surface-2">
            {t("picker.request")}
            <ArrowForward />
          </Link>
        </div>
      ) : (
        <>
          <p aria-live="polite" className="text-sm text-ink-2">{t("picker.matching", { count: total, countLabel: count })}</p>
          {group("own", own.length > 0 ? t("picker.yourCourses") : null, shownOwn)}
          {group("rest", own.length > 0 && rest.length > 0 ? t("picker.otherCourses") : null, shownRest)}
          {total > shown.length ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {shown.length < MOST_ROWS ? (
                <button
                  type="button"
                  onClick={() => setLimit((n) => Math.min(n + MORE_ROWS, MOST_ROWS))}
                  className="inline-flex min-h-11 items-center rounded-pill border border-aubergine-deep px-5 font-semibold text-ink hover:bg-surface-2"
                >
                  {t("picker.showMore")}
                </button>
              ) : null}
              <p className="text-sm text-ink-2">{t("picker.narrow", { shownLabel: format.number(shown.length, { numberingSystem: "latn" }) })}</p>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
