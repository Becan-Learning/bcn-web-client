import type { Session, SessionEvent } from "@becan/player";
import { createSessionTimeClient, replyForPlayer, type EndReason, type SessionTimeClient } from "./session-time-client";

/* Session time on the device (ADR 0013): the core counts the seconds and the app carries them. A heartbeat every 30 seconds as long as the
   Chapter screen is open, with a single body, `takeCountedSeconds()`, and the whole server reply is handed to
   `reportHeartbeat`: the core decides what happens for `superseded` and `closed`. No Plan limits Session time (ADR 0021), so the time is counted for Insights only.
   When the session ends — an `end` event from the core, or the student leaving — a last heartbeat with whatever remains is sent, then `POST …/end`.

   All calls go in one chain, in order: a heartbeat in flight does not arrive after `end` and lose its seconds. A failed heartbeat does not stop
   the explanation: its seconds are carried to the next heartbeat (the server caps each heartbeat by the time actually elapsed, so nothing is lost and nothing is invented). */

export const HEARTBEAT_MS = 30_000;
/** The largest body the server accepts (`countedSeconds` from 0 to 86400): the seconds carried over from failed heartbeats never exceed it, otherwise the whole body would be rejected */
export const MAX_COUNTED_SECONDS = 86_400;
/** The shortest gap between two heartbeats when sending is hurried by hiding the page (stays within the server's limit: 30 per minute) */
const FLUSH_GAP_MS = 5_000;

type Core = Pick<Session, "takeCountedSeconds" | "reportHeartbeat" | "snapshot">;

export type SessionTime = {
  /** Binds the current core; the returned function unbinds it and keeps the seconds it counted that were not sent (core re-created, or leaving) */
  bind(core: Core): () => void;
  /** Core events: `end` ends the session; the rest is not its concern */
  handleEvent(event: SessionEvent): void;
  /** The student leaves: a last heartbeat, then `end` with `student`. No effect if the session already ended. */
  leave(): void;
  /** Replaces what is called on 401 (follows the live screen) */
  setOnSignedOut(handler: () => void): void;
  /** Starts the heartbeat (and cancels a deferred leave from a temporary unmount, as in StrictMode) */
  start(): void;
  /** Stops the heartbeat and defers the leave to a later cycle: leaving the screen without a leave button (browser back) is the student leaving */
  release(): void;
  /** An urgent heartbeat without waiting for its time — for hiding the page */
  flush(): void;
};

export function createSessionTime({
  sessionId,
  client = createSessionTimeClient(),
  intervalMs = HEARTBEAT_MS,
  onSignedOut,
}: {
  sessionId: string;
  client?: SessionTimeClient;
  intervalMs?: number;
  /** The sign-in session has ended (401): does not heal by repeating, so the student goes back to sign-in */
  onSignedOut?: () => void;
}): SessionTime {
  let signedOut = onSignedOut;
  let core: Core | null = null;
  /** Seconds counted that have not reached the server yet (a heartbeat failed, or a core was unbound) */
  let carry = 0;
  /** The session has ended (or the student left it): no heartbeat from now on */
  let over = false;
  let queued = false;
  let lastBeatAt = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let pendingLeave: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();

  const take = (from: Core | null) => {
    const seconds = Math.min(carry + (from?.takeCountedSeconds() ?? 0), MAX_COUNTED_SECONDS);
    carry = 0;
    return seconds;
  };

  const stopTimer = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };

  async function sendBeat(keepalive: boolean) {
    const from = core;
    if (over || !from) return;
    lastBeatAt = Date.now();
    const seconds = take(from);
    const result = await client.heartbeat(sessionId, seconds, { keepalive });
    if (result.kind === "failed") {
      carry = Math.min(carry + seconds, MAX_COUNTED_SECONDS);
      return;
    }
    if (over) return;
    if (result.kind === "signed-out") {
      /* Does not heal by repeating, and `end` is no use without a sign-in session */
      over = true;
      stopTimer();
      signedOut?.();
      return;
    }
    const current = core;
    if (!current) return;
    /* 404: the server does not know the session, so it is closed on its side; the core is stopped as if it had said `closed` */
    const reply = result.kind === "gone" ? replyForPlayer("closed") : result.reply;
    current.reportHeartbeat(reply);
    /* `superseded` and `closed` stopped the core: no session from now on and no `end` is sent (the server already closed it). It is tracked here,
       not from `snapshot().ended`: the core sets `ended` for `idle` too, before it emits the `end` event. */
    if (reply.state === "superseded" || reply.state === "closed") {
      over = true;
      stopTimer();
    }
  }

  function beat(keepalive = false) {
    if (over || queued || !core) return;
    queued = true;
    chain = chain
      .then(() => sendBeat(keepalive))
      .catch((error) => console.error("Heartbeat failed", error))
      .finally(() => { queued = false; });
  }

  function finish(reason: EndReason) {
    if (over) return;
    over = true;
    stopTimer();
    if (pendingLeave !== undefined) clearTimeout(pendingLeave);
    pendingLeave = undefined;
    const from = core;
    chain = chain
      .then(async () => {
        /* What remains of the seconds is sent before `end`, otherwise the last part of the heartbeat is lost (the core's documentation) */
        await client.heartbeat(sessionId, take(from), { keepalive: true });
        await client.end(sessionId, reason);
      })
      .catch((error) => console.error("Ending the session failed", error));
  }

  return {
    bind(next) {
      core = next;
      return () => {
        carry += next.takeCountedSeconds();
        if (core === next) core = null;
      };
    },
    handleEvent(event) {
      /* The core's `time_up` ending follows a `grant_spent` reply, which the backend no longer sends and the client no longer parses: only `idle` can arrive */
      if (event.type === "end" && event.reason === "idle") finish("idle");
    },
    leave: () => finish("student"),
    setOnSignedOut(handler) {
      signedOut = handler;
    },
    start() {
      if (pendingLeave !== undefined) clearTimeout(pendingLeave);
      pendingLeave = undefined;
      if (over || timer !== undefined) return;
      timer = setInterval(() => beat(), intervalMs);
    },
    release() {
      stopTimer();
      if (over || pendingLeave !== undefined) return;
      pendingLeave = setTimeout(() => finish("student"), 0);
    },
    flush() {
      if (Date.now() - lastBeatAt < FLUSH_GAP_MS) return;
      beat(true);
    },
  };
}
