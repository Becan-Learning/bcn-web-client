/* Acknowledgement: a short clip played as soon as «أرسل» is pressed, before any reply arrives from the agent (ADR 0003). Its wording is neutral
   so it fits a question and a request alike. Its clips are `voices/{voice_key}/{lang}/ack-1 … ack-n.mp3` (bundle spec §2.3); only `ack-1` is guaranteed,
   and the lesson does not say how many there are: we step through the numbers, and the first number with no clip (a load error) fixes the count, so we go back to `ack-1` and do not repeat it.
   It is an audio element independent of the player clock: the player clock is the single source at any moment, and the paused explanation runs on it.

   `play()` resolves when the clip ends, fails or is stopped (it never rejects): the agent's voice stays muted until then so the two do not overlap. */

export type AckPlayer = {
  /** Picks the next clip and plays it now; resolves when it ends, fails or is stopped. With no URL (the lesson's voice is unknown) it resolves at once. Called inside the student's press. */
  play(): Promise<void>;
  stop(): void;
};

export type AckOptions = {
  /** URL of `ack-<n>` for the current lesson, or null if its voice is not known yet */
  urlFor(n: number): string | null;
  createAudio?: () => HTMLAudioElement;
  /** Cap on the stepping when the count is not known */
  max?: number;
  /** Longest wait for the end of a clip whose end event never fires (a hung network) */
  limitMs?: number;
};

export function createAckPlayer({ urlFor, createAudio = () => new Audio(), max = 8, limitMs = 8_000 }: AckOptions): AckPlayer {
  let audio: HTMLAudioElement | null = null;
  let known = max;
  let next = 1;
  let settle: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const done = () => {
    clearTimeout(timer);
    const resolve = settle;
    settle = null;
    resolve?.();
  };

  const start = (n: number) => {
    const url = urlFor(n);
    if (!url) return done();
    audio ??= createAudio();
    const element = audio;
    element.onended = done;
    element.onerror = () => {
      if (n > 1) {
        known = n - 1;
        next = known >= 2 ? 2 : 1;
        start(1);
      } else {
        done();
      }
    };
    element.src = url;
    element.play().catch(done);
  };

  return {
    play() {
      done();
      const finished = new Promise<void>((resolve) => {
        settle = resolve;
      });
      timer = setTimeout(done, limitMs);
      const n = next;
      next = n >= known ? 1 : n + 1;
      start(n);
      return finished;
    },
    stop() {
      if (audio) {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
      }
      done();
    },
  };
}
