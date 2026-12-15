/* The Course a student is looking at when they open the plans page from a locked Chapter. It is carried in the URL (`/plans?course=<course id>`, the same id the course page uses),
   so the plans page can remember it and the payment page can preselect it (web tickets 129 and 130). Read it with `PLANS_COURSE_PARAM`, never a string of its own. */
export const PLANS_COURSE_PARAM = "course";

export function plansHref(courseId: string): string {
  return `/plans?${new URLSearchParams({ [PLANS_COURSE_PARAM]: courseId })}`;
}
