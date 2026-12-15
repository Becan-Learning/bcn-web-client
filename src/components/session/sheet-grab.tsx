"use client";

import type { ReactNode } from "react";
import { useDragControls, type PanInfo } from "motion/react";
import { useReducedMotion } from "./use-reduced-motion";

/* Mobile sheets (the index and the chat) close by dragging them down from their handle and header, not from their content (which stays scrollable). Motion moves the sheet with
   the finger without React state, and returns it to its place if the drag was not enough. */

/** A drag farther than this (in pixels) or faster than this (pixels per second) closes the sheet */
const DISMISS_DISTANCE = 96;
const DISMISS_SPEED = 600;

export function useSheetDrag(onDismiss: () => void) {
  const controls = useDragControls();
  const reduce = useReducedMotion();
  return {
    /** Spread onto the sheet's `motion.*` */
    sheet: {
      drag: "y" as const,
      dragControls: controls,
      dragListener: false,
      dragConstraints: { top: 0, bottom: 0 },
      dragElastic: { top: 0, bottom: 1 },
      /* Returning to place is instant for anyone who asked for reduced motion */
      dragTransition: reduce ? { bounceStiffness: 4000, bounceDamping: 200 } : { bounceStiffness: 500, bounceDamping: 40 },
      onDragEnd: (_event: PointerEvent | MouseEvent | TouchEvent, info: PanInfo) => {
        if (info.offset.y > DISMISS_DISTANCE || info.velocity.y > DISMISS_SPEED) onDismiss();
      },
    },
    /** The drag starts from the handle and header, not from a button or link inside them */
    start: (event: React.PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("button, a")) return;
      controls.start(event);
    },
  };
}

/** The sheet's handle and header: the short line at its top (decoration), the title row and the close button. `touch-none` so the browser does not scroll the page instead of dragging. */
export function SheetGrab({ drag, children }: { drag: ReturnType<typeof useSheetDrag>; children: ReactNode }) {
  return (
    <div onPointerDown={drag.start} className="flex shrink-0 touch-none select-none flex-col">
      <span aria-hidden="true" className="mx-auto mb-1 mt-2.5 h-[5px] w-10 rounded-pill bg-ink-2/50" />
      <div className="flex items-center gap-2.5 pb-3 pe-2 ps-5 pt-1">{children}</div>
    </div>
  );
}
