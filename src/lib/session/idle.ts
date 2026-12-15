/* What must not compete with the page's first paint or its hydration: it runs when the thread is free, and does not run at all if the browser asks to save data. */

/** Safari fallback (it has no `requestIdleCallback`): shortly after hydration */
const FALLBACK_DELAY_MS = 1_500;
/** The furthest the execution is deferred if the thread stays busy */
const IDLE_TIMEOUT_MS = 3_000;

/** Does the browser ask to save data? Warm-up is skipped and the press path works without it. */
export function dataSaverOn(): boolean {
  const connection = (typeof navigator === "undefined" ? undefined : navigator) as (Navigator & { connection?: { saveData?: boolean } }) | undefined;
  return connection?.connection?.saveData === true;
}

/** Runs `task` when idle; the returned function cancels it if it has not started. */
export function whenIdle(task: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const handle = requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS });
    return () => cancelIdleCallback(handle);
  }
  const handle = setTimeout(task, FALLBACK_DELAY_MS);
  return () => clearTimeout(handle);
}
