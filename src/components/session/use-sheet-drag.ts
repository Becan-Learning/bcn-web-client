import { useDragControls, type PanInfo } from "motion/react";
import { useReducedMotion } from "./use-reduced-motion";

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
