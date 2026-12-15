import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { BoardModel } from "./session-screen";

/** Entering the full-screen board and leaving it. Entering is in the student's own press (the browser's condition for full screen), then an attempt to lock the orientation
    to horizontal (most browsers reject it outside full screen or on desktop: the rejection is ignored). Without the Fullscreen API the board fills the page itself
    and Escape leaves it. Leaving full screen by something other than our button (the system button or Escape) leaves the board too.

    Focus: each of the two buttons disappears when pressed (the enter button disappears as the board fills, and the exit button disappears as the arrangement returns), so focus goes to
    the other if it fell to `body`. And it is moved only by the student's own press (the button or Escape): flipping the device to the board and the browser leaving
    full screen do not take focus. */
export function useFullBoard(
  { expanded, setExpanded }: BoardModel,
  enterRef: RefObject<HTMLButtonElement | null>,
  exitRef: RefObject<HTMLButtonElement | null>,
) {
  /* The full screen we asked for, not one that was there before us */
  const ours = useRef(false);
  /* Which of the two buttons takes focus after the arrangement changes its shape */
  const focusNext = useRef<RefObject<HTMLButtonElement | null> | null>(null);

  const leave = useCallback(() => {
    if (!ours.current) return;
    ours.current = false;
    /* The spec lets `unlock` throw: that does not prevent leaving full screen */
    try {
      orientation()?.unlock?.();
    } catch {
      /* Nothing locked to unlock */
    }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  }, []);

  const enter = () => {
    focusNext.current = exitRef;
    setExpanded(true);
    const root = document.documentElement;
    if (document.fullscreenElement || !root.requestFullscreen) return;
    ours.current = true;
    root.requestFullscreen({ navigationUI: "hide" }).then(
      () => {
        /* The student left before the browser accepted the request: neither full screen nor the orientation lock stays */
        if (!ours.current) {
          document.exitFullscreen().catch(() => undefined);
          return;
        }
        orientation()?.lock?.("landscape").catch(() => undefined);
      },
      () => {
        ours.current = false;
      },
    );
  };

  const exit = () => {
    focusNext.current = enterRef;
    setExpanded(false);
    leave();
  };

  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    if (next && (!document.activeElement || document.activeElement === document.body)) next.current?.focus();
  }, [expanded]);

  useEffect(() => {
    const onChange = () => {
      if (document.fullscreenElement || !ours.current) return;
      ours.current = false;
      setExpanded(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [setExpanded]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || ours.current) return;
      focusNext.current = enterRef;
      setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, setExpanded, enterRef]);

  /* Leaving the session: neither full screen nor the orientation lock stays */
  useEffect(() => leave, [leave]);

  return { enter, exit };
}

/** `lock`/`unlock` are not in TypeScript's types for `ScreenOrientation` in every version, and are absent in Safari */
function orientation() {
  return (window.screen as Screen & { orientation?: ScreenOrientation & { lock?: (to: "landscape") => Promise<void>; unlock?: () => void } })
    .orientation;
}
