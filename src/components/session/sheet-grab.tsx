"use client";

import type { ReactNode } from "react";
import type { useSheetDrag } from "./use-sheet-drag";

/* Mobile sheets (the index and the chat) close by dragging them down from their handle and header, not from their content (which stays scrollable). Motion moves the sheet with
   the finger without React state, and returns it to its place if the drag was not enough. */

/** The sheet's handle and header: the short line at its top (decoration), the title row and the close button. `touch-none` so the browser does not scroll the page instead of dragging. */
export function SheetGrab({ drag, children }: { drag: ReturnType<typeof useSheetDrag>; children: ReactNode }) {
  return (
    <div onPointerDown={drag.start} className="flex shrink-0 touch-none select-none flex-col">
      <span aria-hidden="true" className="mx-auto mb-1 mt-2.5 h-[5px] w-10 rounded-pill bg-ink-2/50" />
      <div className="flex items-center gap-2.5 pb-3 pe-2 ps-5 pt-1">{children}</div>
    </div>
  );
}
