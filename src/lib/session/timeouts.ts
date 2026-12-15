/* Timeouts for the session-opening path, for writing progress and for the other calls from the device to the backend: all the values are in one place, and each is sized to what its step transfers, not one guess for all.

   A poor network makes a step hang with no error (a stalled connection, not a drop), so the «جارٍ التحضير» (Preparing) state stays forever. After the timeout the student drops to
   the existing failure state («حاول مرة ثانية») and the next attempt starts afresh.

   What is cancelled by a signal (`fetch`) really cuts the request; what cannot be cancelled (`import()`, `FontFace.load()` and loading an audio element) is not stopped:
   the timeout only stops waiting for it (`withDeadline`) and it keeps downloading in the background, so the next attempt may find it ready. */

export const TIMEOUTS_MS = {
  /* The stage module (`import("@becan/stage")`): one chunk of about 2.1 MB raw and 700 KB compressed, the largest transfer at opening.
     At 400 kbit/s it takes 15 seconds and at 150 kbit/s about 40 seconds; anything beyond a minute is not slow but stuck. It is not cancelled, only waited for */
  engine: 60_000,
  /* The stage fonts: twelve woff2 files totalling 284 KB (the bundle loads all of them whatever the language). Not cancelled either */
  fonts: 30_000,
  /* JSON files from the network (`chapter.json`, `lesson.json` and the topic file): up to 13 KB, and the time is round-trip time, not transfer time
     (and the `/cdn` rewrite adds a hop to the network). Cancelled by a signal, and covers reading the body */
  json: 15_000,
  /* `POST /sessions`: a small body, but the server locks the account's plan and computes the limits in a transaction that may start with a cold prefix. If the request is cut after
     the server carried it out, the next attempt "resumes the open one" (`issueStudySession`), so no second session is opened and nothing is counted twice */
  openSession: 20_000,
  /* Audio readiness (`canplay`) for the topic file (1.5 to 2.5 MB): it need not be downloaded in full, only enough to start playing. Not cancelled */
  audioReady: 30_000,
  /* Writing the resume point and the Pace: a one-line body */
  progressWrite: 10_000,
  /* Reading the grant after a `used-up` rejection (`GET /me/allowance`): a small body, and a server that reads and does not lock. Uses the `timeoutSignal` signal, not `AbortSignal.timeout`: the latter's timer is inside Node,
     so the tests' fake timers do not control it (docs/STATE.md, pitfall 12). It was 5 seconds in `session-view.tsx` */
  allowanceRead: 5_000,
  /* The two session-time calls, the heartbeat and `end` (`session-time-client.ts`): their body is one line as well. Outside the opening path, they are gathered here with the other timeouts and
     nothing more; the value was 10 seconds */
  sessionTime: 10_000,
  /* Calling the tutor (`POST /sessions/:id/tutor`): the server checks the session, dispatches the agent and mints the room token. It was a constant of its own in `tutor-dispatch.ts` */
  tutorDispatch: 15_000,
  /* Enrolling and un-enrolling (`PUT` and `DELETE /me/enrollments/:course`): a one-row write with no body. A request that hangs ends in the error state, not in a button pending for ever */
  enrollmentWrite: 10_000,
} as const;

export type TimeoutStep = keyof typeof TIMEOUTS_MS;

/** A step's timeout expired. `step` is its name, for the log. */
export class StepTimeoutError extends Error {
  /** `repeated`: this same step timed out twice in a row (`chapter-files.ts`): the second wait did not help, so reloading the page remains */
  constructor(readonly step: TimeoutStep, readonly ms: number, readonly repeated = false) {
    super(`The "${step}" step did not finish within ${ms} ms`);
    this.name = "StepTimeoutError";
  }
}

/**
 * A signal that aborts after `ms`. Used instead of `AbortSignal.timeout` because its timer comes from `setTimeout`, so tests control it with fake timers. The signal stays
 * alive until the body has been read, so it covers `response.json()`.
 */
export function timeoutSignal(step: TimeoutStep): AbortSignal {
  const controller = new AbortController();
  const ms = TIMEOUTS_MS[step];
  const timer = setTimeout(() => controller.abort(new StepTimeoutError(step, ms)), ms);
  /* Does not hold Node open (tests) and does not harm the browser */
  (timer as { unref?: () => void }).unref?.();
  return controller.signal;
}

/** A running deadline: `promise` rejects after the timeout or follows the work, and `cancel` only clears the timer (the promise follows the work afterwards and is not rejected by the timeout). */
export type Deadline<T> = { promise: Promise<T>; cancel: () => void };

/**
 * Waits for work that cannot be cancelled, with an upper bound: it rejects with `StepTimeoutError` after the timeout, and the work itself keeps running (its late rejection is swallowed here).
 * Whoever abandons the wait (its owner left or a newer piece of work replaced it) calls `cancel`, so no timer is left to reject after it is gone.
 */
export function startDeadline<T>(step: TimeoutStep, work: Promise<T>): Deadline<T> {
  const ms = TIMEOUTS_MS[step];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => reject(new StepTimeoutError(step, ms)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
  return { promise, cancel: () => clearTimeout(timer) };
}

export function withDeadline<T>(step: TimeoutStep, work: Promise<T>): Promise<T> {
  return startDeadline(step, work).promise;
}
