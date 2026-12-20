/* The Course a student is looking at when they open the plans page from a locked Chapter. It is carried in the URL (`/plans?course=<course id>`, the same id the course page uses),
   so the plans page can remember it and the payment page can preselect it (web tickets 129 and 130). Read it with `PLANS_COURSE_PARAM`, never a string of its own. */
export const PLANS_COURSE_PARAM = "course";

export function plansHref(courseId: string): string {
  return `/plans?${new URLSearchParams({ [PLANS_COURSE_PARAM]: courseId })}`;
}

/* The payment page's URL: `/checkout?plan=<plan id>` plus, when the student came from a locked Chapter, `&course=<course id>` (the same `course` parameter and id as the plans page,
   so the payment page reads the Course with `PLANS_COURSE_PARAM` too). Web ticket 130 builds the page on these two names. */
export const CHECKOUT_PLAN_PARAM = "plan";

export function checkoutHref(planId: string, courseId?: string | null): string {
  const query = new URLSearchParams({ [CHECKOUT_PLAN_PARAM]: planId });
  if (courseId) query.set(PLANS_COURSE_PARAM, courseId);
  return `/checkout?${query}`;
}

/* A guest signs up first and lands on the same payment page: the sign-up page's `next` carries it. */
export function signUpThenCheckoutHref(planId: string, courseId?: string | null): string {
  return `/join?${new URLSearchParams({ next: checkoutHref(planId, courseId) })}`;
}

/* The All courses Plan's id, as the backend seeds it. A Single course student's Upgrade is `plan=all-courses` with no Course (the backend reads that as an Upgrade), and the settings Plan page links to it without the plan list. */
export const ALL_COURSES_PLAN_ID = "all-courses";
