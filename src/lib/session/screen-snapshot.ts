import type { SessionSnapshot } from "@becan/player";

/* The session snapshot as the screen needs it. The core emits a new snapshot every frame while sound is heard (the audio clock's position), and nothing on the screen
   changes with the position except the progress line (drawn outside React from `ProgressFeed`) and reaching the end of the clip (`isPausable`). So the screen is
   redrawn only when what is visible changes, and the progress line alone follows every frame. */

/** Within this much of the end of the clip it counts as finished: nothing can be paused after it */
const END_MS = 50;

/** Is the core's sound being heard now? A generic clip playing over the stage (a Pace confirmation or «لا أقدر») is audible sound. The core (0.5.1) keeps `playing`
    true when what is reserved beneath it was playing, but when that was paused (the student paused it, a greeting is waiting, or an end screen) `playing` stays false
    while the clip is heard: so the `generic` condition stays so that the button says «وقّف» (pause), not «شغّل» (play), and pressing it cuts the clip and leaves the explanation paused. */
export function isSpeaking(snapshot: SessionSnapshot): boolean {
  const p = snapshot.playback;
  return p !== null && (p.playing || p.generic !== null);
}

/** Is the audio playing now, or paused in the middle of a clip? After the clip has finished and the button is awaited, nothing can be paused. */
export function isPausable(snapshot: SessionSnapshot): boolean {
  const p = snapshot.playback;
  if (!p?.clip || snapshot.loading || p.checkpoint?.awaiting) return false;
  if (p.generic !== null) return true;
  return p.playing || p.positionMs < p.durationMs - END_MS;
}

/** What is said about the explanation: `idle` without text (waiting for a button), `live` the spoken explanation, `paused` paused by the student,
    `question` a comprehension question awaiting an answer, `connecting` preparing, and `cut` unable to continue. */
export type Phase = "idle" | "connecting" | "live" | "paused" | "question" | "cut";

/** The explanation's state for the top bar and the buttons, from the snapshot alone */
export function phaseOf(snapshot: SessionSnapshot | null): Phase {
  if (!snapshot) return "connecting";
  const p = snapshot.playback;
  if (snapshot.error) return "cut";
  if (snapshot.loading) return "connecting";
  if (p?.checkpoint?.awaiting) return "question";
  if (p && isSpeaking(snapshot)) return "live";
  if (isPausable(snapshot)) return "paused";
  return "idle";
}

/** A place in the Chapter as one text key (`lesson/topic`): the index positions, and the position from which a jump was rejected */
export function placeKey(lesson: string | null | undefined, topic: string | null | undefined): string {
  return `${lesson}/${topic}`;
}

/** The session is over (time, idleness or otherwise): leaving drops the screen with no confirmation, and the core rejects every command */
export function isOver(snapshot: SessionSnapshot | null): boolean {
  return snapshot !== null && (snapshot.ended !== null || snapshot.phase === "time-up");
}

/** The Chapter can be navigated (the index, «اشرح السلايد» (Explain the slide)): a snapshot with no interruption and the session running */
export function isNavigable(snapshot: SessionSnapshot | null): boolean {
  return snapshot !== null && !snapshot.error && !isOver(snapshot);
}

/** The first-session tour: when the bar appears including «اسأل» (Ask) (after the greeting starts, and before an error or an end) */
export function tourReady(snapshot: SessionSnapshot | null, askReady: boolean): boolean {
  return askReady && snapshot !== null && isNavigable(snapshot) && !snapshot.loading;
}

/** An open discussion from which the explanation resumes with «كمّل» (Continue) (ADR 0009): in the topic, the introduction and the comprehension question. */
export function offersContinue(snapshot: SessionSnapshot): boolean {
  const { phase } = snapshot;
  return snapshot.discussion !== null && (phase === "topic" || phase === "intro" || phase === "checkpoint");
}

/** Does the current topic show at a pace other than the session's pace? Then «أعد هذا الموضوع بالوتيرة الجديدة» (Replay this topic at the new pace) is shown. */
export function canRestartAtNewPace(snapshot: SessionSnapshot): boolean {
  return snapshot.topic !== null && snapshot.topicPace !== null && snapshot.topicPace !== snapshot.pace;
}

/** How far the current clip has got, from 0 to 1; null with no clip */
export function clipProgress(snapshot: SessionSnapshot): number | null {
  const p = snapshot.playback;
  return p?.clip && p.durationMs > 0 ? Math.min(1, Math.max(0, p.positionMs / p.durationMs)) : null;
}

/** The deepest the core rebuilds on every snapshot: snapshot -> `playback` -> `checkpoint` -> `choices` -> the choice -> its fields. Below this depth
    the comprehension question's choices would be compared by identity, so two snapshots would never be equal, and the screen would be redrawn every frame while the question is shown. */
const DEPTH = 5;

/**
 * Are the two snapshots equal in everything that is drawn? The position and the count of applied operations are not compared, and reaching the end of the clip is compared in their place. The core rebuilds some
 * objects on every snapshot (the sentence, the comprehension question, the discussion, «ارجع لمكانك» (Go back to your place)), so they are compared by content to a limited depth, and what has a stable identity
 * (the lesson file, the clip) is compared by identity alone.
 */
export function sameScreen(a: SessionSnapshot, b: SessionSnapshot): boolean {
  return similar({ ...a, playback: visible(a.playback) }, { ...b, playback: visible(b.playback) }, DEPTH);
}

function visible(playback: SessionSnapshot["playback"]) {
  if (!playback) return null;
  const { positionMs, ...rest } = playback;
  return { ...rest, applied: 0, nearEnd: positionMs >= playback.durationMs - END_MS };
}

function similar(a: unknown, b: unknown, depth: number): boolean {
  if (Object.is(a, b)) return true;
  if (depth === 0 || typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => similar(x, b[i], depth - 1));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => similar(left[key], right[key], depth - 1));
}

/** The clip's position for the progress line: written with every snapshot and read in `ProgressLine` without React state. */
export type ProgressFeed = {
  get: () => number | null;
  subscribe: (listener: () => void) => () => void;
};

export function createProgressFeed(): ProgressFeed & { set: (value: number | null) => void } {
  let value: number | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (next === value) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
