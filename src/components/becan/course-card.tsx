import { getLocale } from "next-intl/server";
import { localize } from "@/i18n/localized";
import { ArrowForward } from "@/components/becan/icons";
import { SubjectIcon } from "./subject-icon";
import { TONES } from "@/lib/courses/presentation";
import type { CourseSummary } from "@/lib/courses/schema";

/* The course card body — a single source for /courses and /home.

   Extracted from finder.tsx so the dashboard can use it without a copy: a copy makes
   the two cards drift apart with the first edit.

   The wrapper stays per screen: the finder wraps it in motion for the entrance
   and scroll animation, and the dashboard wraps it in a static link. The stamp's scroll
   animation became CSS, not Motion — a fixed animation not driven by a runtime
   event, which is a CLAUDE.md rule. */

export async function CourseCardBody({
  course,
}: {
  course: CourseSummary;
}) {
  const locale = await getLocale();
  const tone = TONES[course.tone];

  return (
    <>
      {/* The stamp — the same icon at a large size, bleeding from the corner and making the card's
          texture. Low opacity so it does not compete with the text. */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-5 -end-5 block h-28 w-28 opacity-15 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 ${tone.icon}`}
      >
        <SubjectIcon icon={course.icon} className="h-full w-full" />
      </span>

      <div className="relative flex items-start justify-between gap-2">
        <span
          dir="ltr"
          className={`rounded-pill border px-2 py-0.5 text-[11px] font-semibold ${tone.chip}`}
        >
          {course.code}
        </span>
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-pill border transition-colors group-hover:bg-pressable group-hover:text-on-pressable ${tone.arrow}`}
        >
          <ArrowForward className="h-3.5 w-3.5" />
        </span>
      </div>

      {/* Name lockup — the small symbol is attached to the name so they read as one unit */}
      <div className="relative mt-3">
        <div className="flex items-start gap-2">
          <SubjectIcon
            icon={course.icon}
            className={`mt-0.5 h-5 w-5 shrink-0 ${tone.icon}`}
          />
          <h3
            className={`line-clamp-2 font-display text-[15px] leading-snug font-semibold ${tone.title}`}
          >
            {localize(course.name, locale)}
          </h3>
        </div>

        <p className={`mt-1.5 text-[11px] ${tone.meta}`}>
          {localize(course.institution.name, locale)}
        </p>
      </div>
    </>
  );
}
