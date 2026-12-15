# The course page and the session follow the Plan: one free Chapter, locked Chapters, no time limits

Status: **accepted** (2026-12-15). The web side of [ADR 0021](https://github.com/Becan-Learning/becan-workspace/blob/dev/docs/adr/0021-plans-sell-a-course-for-the-term.md) in the workspace repo ([spec](https://github.com/Becan-Learning/becan-workspace/issues/86), ticket bcn-web-client#128), on the backend's `free` mark (bcn-backend-main#95) and its removal of the grant (#94). It replaces what the web did for [ADR 0013](https://github.com/Becan-Learning/becan-workspace/blob/dev/docs/adr/0013-the-device-measures-session-time.md) in the workspace repo: the Allowance of Session time, the "minutes left" line and chip, the used-up and slots-full blocks, and the `time-up` ending. The device still counts Session time and sends the heartbeat, for Insights only.

## Decisions

- **A Chapter is open when it is the Free chapter, or the Plan covers the Course.** One function decides it for both pages, `chapterAccess` (`lib/allowance/rules.ts`): `open`, `locked` or `unpublished`. An unlimited account (an admin with two-step verification) opens everything, including an unpublished Chapter.
- **There is no enroll step.** The primary button of a course page no longer enrolls. An open Chapter's "ابدأ الشرح" goes straight to the Session, and the backend adds the Enrollment when the Session opens. A student who holds the Course can remove it from their courses; the home page still lists the held Courses.
- **A locked Chapter links to `/plans?course=<course id>`** (`lib/plans/course-param.ts`: `PLANS_COURSE_PARAM` and `plansHref`), so the plans page and the payment page can remember the Course. A guest is still sent to sign-up and back to the course.
- **The Session page redirects a locked Chapter to the course page**, and the session screen does the same when the backend refuses with `403 CHAPTER_LOCKED`. The page never asks for the Enrollments.
- **When the Allowance cannot be read, a published Chapter counts as open:** the backend is the one that refuses, and the refusal returns the student to the course page.
- **The heartbeat reply is the state only.** `session-time-client.ts` passes it to the player's `reportHeartbeat` as it is. bcn-stage 0.12.0 removed `secondsLeft`, the `time-up` phase, the `time_up` end reason and `grant_spent` from the player, so nothing is adapted or ignored any more (before 0.12.0 the client added a dummy `secondsLeft` and ignored the core's `time_up` end).

## Consequences

- No screen shows minutes of allowance, Sessions used or Course slots. The estimated length of a Chapter ("about 25 minutes") is content, not an allowance, and stays.
- `GET /plans` now carries `liveAnswers: { cap } | null` and no time limits: `lib/plans/schema.ts` parses it and `toPlanView` leaves the old minutes, hours, courses and sessions facts empty, which the plans page ticket (bcn-web-client#129) replaces. The Allowance and `POST /sessions` also carry the Live answer count (`liveAnswers`, parsed here, shown by bcn-web-client#131). The subscription page shows the Plan, what it opens and its end date; the Live answer count is bcn-web-client#131.
