import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { OutlineModel } from "./session-screen";

/** How long the pointer waits on the outline button before the floating panel opens (an intent, not a pass-through), and how long after it leaves both the button and the panel before it closes */
const HOVER_OPEN_MS = 150;
const HOVER_CLOSE_MS = 400;

/** The floating panel (`rail`): opening it by hover and click, closing it by timer and click outside, and where focus goes. `enabled` in `rail` alone */
export function useFloat(
  model: OutlineModel,
  enabled: boolean,
  button: RefObject<HTMLButtonElement | null>,
  panel: RefObject<HTMLElement | null>,
) {
  const { open } = model;
  /* The intent and close timers: the mouse pointer alone (touch has no hover, so click toggles) */
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
  }, []);
  const latest = useRef(model);
  useEffect(() => {
    latest.current = model;
  });

  /* Opened from the keyboard: focus to the panel (the close button is the first thing in it). Closed while focus is in it (or it fell with its disappearance): it returns to the button */
  const focusIn = useRef(false);
  const focusBack = useRef(false);
  /* Opened by hover: the first click on the button pins it, not folds it (the student meant to open it) */
  const openedBy = useRef<"hover" | "click">("click");
  const close = useCallback(() => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    if (!latest.current.open) return;
    const active = document.activeElement;
    focusBack.current = panel.current !== null && active !== null && panel.current.contains(active);
    latest.current.setOpen(false);
  }, [panel]);
  useLayoutEffect(() => {
    if (open && focusIn.current) {
      focusIn.current = false;
      panel.current?.querySelector<HTMLElement>("[data-outline-close]")?.focus();
    }
    if (!open && focusBack.current) {
      focusBack.current = false;
      button.current?.focus();
    }
  }, [open, button, panel]);

  /* A click outside the button and panel closes it (and focus stays where the student clicked) */
  useEffect(() => {
    if (!open || !enabled) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || panel.current?.contains(target) || button.current?.contains(target)) return;
      close();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open, enabled, close, button, panel]);

  return {
    close,
    hoverIn: (event: React.PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(closeTimer.current);
      if (latest.current.open) return;
      clearTimeout(openTimer.current);
      openTimer.current = setTimeout(() => {
        if (!button.current || latest.current.open) return;
        openedBy.current = "hover";
        latest.current.openFrom(button.current);
      }, HOVER_OPEN_MS);
    },
    hoverOut: (event: React.PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(openTimer.current);
      if (!latest.current.open) return;
      clearTimeout(closeTimer.current);
      closeTimer.current = setTimeout(close, HOVER_CLOSE_MS);
    },
    click: (event: React.MouseEvent<HTMLButtonElement>) => {
      clearTimeout(openTimer.current);
      if (latest.current.open) {
        if (openedBy.current === "hover" && event.detail !== 0) {
          openedBy.current = "click";
          return;
        }
        close();
        return;
      }
      /* Enter and Space are a click with no pointer (`detail === 0`): focus moves to the panel */
      focusIn.current = event.detail === 0;
      openedBy.current = "click";
      latest.current.openFrom(event.currentTarget);
    },
  };
}
