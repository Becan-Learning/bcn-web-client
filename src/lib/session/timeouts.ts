/* Timeouts for the session-opening path, for writing progress and for the other calls from the device to the backend: all the values are in one place, and each is sized to what its step transfers, not one guess for all.

   A poor network makes a step hang with no error (a stalled connection, not a drop), so the «جارٍ التحضير» (Preparing) state stays forever. After the timeout the student drops to
   the existing failure state («حاول مرة ثانية») and the next attempt starts afresh.

   What is cancelled by a signal (`fetch`) really cuts the request; what cannot be cancelled (`import()` and `FontFace.load()`) is not stopped:
   the timeout only stops waiting for it (`withDeadline`) and it keeps downloading in the background, so the next attempt may find it ready.

   Base content's own loads are not here: the player bounds them itself (bcn-stage 0.12.0: 15 s for a JSON file, request and body together, and 30 s for an audio file to become
   playable or for a stall), and fails them with its `LoadTimeoutError`, which ends in the connection-lost state with «حاول مرة ثانية» (Try again). */

export const TIMEOUTS_MS = {
  /* The stage module (`import("@becan/stage")`): one chunk of about 1.7 MB raw and 600 KB compressed (bcn-stage 0.12.0), the largest transfer at opening.
     At 400 kbit/s it takes 12 seconds and at 150 kbit/s about 32 seconds; anything beyond a minute is not slow but stuck. It is not cancelled, only waited for */
  engine: 60_000,
  /* The stage fonts: twelve woff2 files totalling 284 KB (the bundle loads all of them whatever the language). Not cancelled either */
  fonts: 30_000,
  /* `POST /sessions`: a small body, but the server locks the account's plan and computes the limits in a transaction that may start with a cold prefix. If the request is cut after
     the server carried it out, the next attempt "resumes the open one" (`issueStudySession`), so no second session is opened and nothing is counted twice */
  openSession: 20_000,
  /* Writing the resume point and the Pace: a one-line body */
  progressWrite: 10_000,
  /* The two session-time calls, the heartbeat and `end` (`session-time-client.ts`): their body is one line as well. Outside the opening path, they are gathered here with the other timeouts and
     nothing more; the value was 10 seconds */
  sessionTime: 10_000,
  /* Calling the tutor (`POST /sessions/:id/tutor`): the server checks the session, dispatches the agent and mints the room token. It was a constant of its own in `tutor-dispatch.ts` */
  tutorDispatch: 15_000,
  /* Removing a Course from the student's courses (`DELETE /me/enrollments/:course`): a one-row write with no body. A request that hangs ends in the error state, not in a button pending for ever */
  enrollmentWrite: 10_000,
  /* Starting a Payment (`POST /me/payments`): the server first asks Moyasar about the student's unfinished Payments, then creates the intent, so it can take several round trips. A request cut after the server carried it out
     leaves one more unfinished Payment that the next start confirms and ignores, so nothing is charged and nothing is activated twice */
  paymentStart: 30_000,
  /* Confirming a Payment (`POST /me/payments/:id/confirm`): the server asks Moyasar for the payment. Cutting it does no harm: the result page asks again */
  paymentConfirm: 25_000,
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

/**
 * Waits for work that cannot be cancelled, with an upper bound: it rejects with `StepTimeoutError` after the timeout, and the work itself keeps running (its late result is swallowed here).
 * The timer is cleared as soon as the work settles, so none is left behind.
 */
export function withDeadline<T>(step: TimeoutStep, work: Promise<T>): Promise<T> {
  const ms = TIMEOUTS_MS[step];
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StepTimeoutError(step, ms)), ms);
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
}
