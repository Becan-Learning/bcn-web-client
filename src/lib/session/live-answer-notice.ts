/* What the question box says about the Live answer count (ADR 0021, web ticket 131). No React: `components/session/live-answer-notice.tsx` draws the result.

   - A Plan whose count is shown (Free) gets the count while any are left, worded for the Period.
   - A Plan whose count is not shown (paid) never gets a number: one warning once the count left reaches the Plan's threshold, until the student dismisses it or the cap arrives.
   - At the cap both get a reason, and the Base content keeps playing. The reason differs: the Free Period is used (with the date the count comes back), or the paid fair-use limit is reached.
   The tutor speaks the same warning when `left` equals `warnAt`; the screen shows it from reaching the threshold, so a Session that opens below it shows it too.
   `left` is the core's count (the Session's opening, then every `answer_started`); `capped` is the ask flow's `live_answers_used_up` block, which also covers a refusal the count did not predict. */

export type LiveAnswerNotice =
  | { kind: "none" }
  /** A Free student's count left, always above zero */
  | { kind: "count"; left: number }
  /** A paid student is close to the fair-use limit: no number */
  | { kind: "warning" }
  /** No Live answers can be asked: `free` is the Period's count used up, `paid` the fair-use limit */
  | { kind: "cap"; plan: "free" | "paid" };

export function liveAnswerNotice(input: {
  countShown: boolean;
  warnAt: number;
  left: number | null;
  capped: boolean;
  warningDismissed: boolean;
}): LiveAnswerNotice {
  const { countShown, warnAt, left, capped, warningDismissed } = input;
  if (capped || left === 0) return { kind: "cap", plan: countShown ? "free" : "paid" };
  if (left === null) return { kind: "none" };
  if (countShown) return { kind: "count", left };
  return left <= warnAt && !warningDismissed ? { kind: "warning" } : { kind: "none" };
}
