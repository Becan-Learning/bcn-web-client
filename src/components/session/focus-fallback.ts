/* Where focus goes when what held it disappears and no other place claims it, so it does not fall to `body`. The mechanism is one (the first existing element of a list), and the two
   orders differ on purpose (`docs/STATE.md`, pitfall 24):

   - **After a panel** (`AFTER_PANEL`): the chat panel folds (with «كمّل» (Continue) in it, or it was opened alone and then closed), or the zoom closes and the slides under it are gone:
     to «اسأل» (Ask) first, since it is the panel's door and the student returns to it from there; otherwise (disabled) «وقّف» (Pause).
   - **After a transient button in the bar** (`AFTER_TRANSIENT`): «ارجع لمكانك» (Go back to your place) or «أعد الموضوع» (Replay the topic) disappeared while it held focus: to the nearest permanent button in the same
     bar, «وقّف» (Pause) in the middle, then «اسأل» (Ask), then «السلايدات» (Slides). */

export const AFTER_PANEL = ['[data-tool="ask"]:not(:disabled)', "[data-session-pause]"] as const;
export const AFTER_TRANSIENT = ["[data-session-pause]", '[data-tool="ask"]:not(:disabled)', '[data-tool="slides"]'] as const;

/** Focuses the first element matching the list in its order inside `root`; false if nothing is found (or there is no root) */
export function focusFirst(selectors: readonly string[], root: ParentNode | null = document): boolean {
  const target = selectors.map((selector) => root?.querySelector<HTMLElement>(selector)).find((element) => element);
  target?.focus();
  return target !== undefined;
}

/** Focus goes to «اسأل» (Ask), otherwise «وقّف» (Pause): for when a panel that held focus disappears */
export function focusAskOrPause() {
  focusFirst(AFTER_PANEL);
}
