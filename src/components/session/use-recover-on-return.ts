"use client";

import { useEffect, useRef } from "react";

/**
 * The disconnection bar («تعذّر الاتصال» (Could not connect) and «حاول مرة ثانية» (Try again)) is handled on its own when the network returns, so the student does not press anything once the device is back online.
 *
 * - `online` while disconnected: one attempt; likewise when the tab becomes visible again (`online` does not always arrive in some mobile browsers), unless
 *   the browser says it is offline (an attempt that fails at once is no use, and `online` is coming).
 * - No loop: nothing runs except on an event, and each source is armed by its opposite (`offline` for the first, the tab being hidden for the second); so an automatic attempt that failed leaves the bar
 *   with its manual button until an `online` event arrives after a new `offline`.
 * - No duplication: after the attempt the bar counts as not disconnected at the same moment (before the re-render), so two consecutive events do not produce two attempts, and the attempt
 *   in progress (the bar gone) is not repeated.
 * - No automatic attempt while the student is in a discussion or a live answer is running (`hold`, from `snapshot.discussion`): rebuilding the core ruins the «اسأل» (Ask) stream and closes the room link,
 *   cutting the answer because the student switched tabs and came back. The event is ignored and its arming is not consumed, and the attempt is not deferred until after the discussion: the discussion ending does not trigger
 *   anything, and the bar stays with its manual button until a new return comes.
 * - The manual button stays as it is: it calls the same `retry`, at the student's decision.
 */
export function useRecoverOnReturn(cut: boolean, retry: () => void, hold = false) {
  const live = useRef({ cut, retry, hold });
  useEffect(() => {
    live.current = { cut, retry, hold };
  });

  useEffect(() => {
    let onlineArmed = true;
    let visibleArmed = true;
    const attempt = () => {
      live.current.cut = false;
      live.current.retry();
    };
    const onOnline = () => {
      if (!onlineArmed || !live.current.cut || live.current.hold) return;
      onlineArmed = false;
      attempt();
    };
    const onOffline = () => {
      onlineArmed = true;
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        visibleArmed = true;
        return;
      }
      if (!visibleArmed || !live.current.cut || live.current.hold || navigator.onLine === false) return;
      visibleArmed = false;
      attempt();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
}
