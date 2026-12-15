import { useCallback, useSyncExternalStore } from "react";

/* A replacement for motion's useReducedMotion inside the session.

   Motion's version reads the system preference on the first render on the client, so hydration sees true while the
   server render is false. And `reduce` changes the tree's shape (BoardPresence adds
   AnimatePresence or removes it), so the useId identifier in LanguageChoice changes and
   hydration breaks for anyone who enabled "reduce motion".

   Here the server snapshot is false and is used during hydration itself, then React corrects the value
   with a second render — the same pattern as in use-session-layout. */
const REDUCE_MQ = "(prefers-reduced-motion: reduce)";

export function useReducedMotion() {
  const subscribe = useCallback((notify: () => void) => {
    const mq = window.matchMedia(REDUCE_MQ);
    mq.addEventListener("change", notify);
    return () => mq.removeEventListener("change", notify);
  }, []);

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(REDUCE_MQ).matches,
    () => false,
  );
}
