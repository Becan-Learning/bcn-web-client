"use client";

import type { ReactNode } from "react";
import { useDragControls, type PanInfo } from "motion/react";
import { useReducedMotion } from "./use-reduced-motion";

/* أوراق الجوال (الفهرس والمحادثة) تُغلق بسحبها إلى الأسفل من مقبضها ورأسها، لا من محتواها (يبقى يُمرَّر). Motion يحرّك الورقة مع
   الإصبع بلا حالة React، ويعيدها إلى مكانها إن لم يكفِ السحب. */

/** سحبٌ أبعد من هذا (بالبكسل) أو أسرع من هذا (بكسل في الثانية) يغلق الورقة */
const DISMISS_DISTANCE = 96;
const DISMISS_SPEED = 600;

export function useSheetDrag(onDismiss: () => void) {
  const controls = useDragControls();
  const reduce = useReducedMotion();
  return {
    /** تُنشر على `motion.*` الورقة */
    sheet: {
      drag: "y" as const,
      dragControls: controls,
      dragListener: false,
      dragConstraints: { top: 0, bottom: 0 },
      dragElastic: { top: 0, bottom: 1 },
      /* العودة إلى المكان فورية لمن طلب تقليل الحركة */
      dragTransition: reduce ? { bounceStiffness: 4000, bounceDamping: 200 } : { bounceStiffness: 500, bounceDamping: 40 },
      onDragEnd: (_event: PointerEvent | MouseEvent | TouchEvent, info: PanInfo) => {
        if (info.offset.y > DISMISS_DISTANCE || info.velocity.y > DISMISS_SPEED) onDismiss();
      },
    },
    /** يبدأ السحب من المقبض والرأس، لا من زرّ أو رابط فيهما */
    start: (event: React.PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("button, a")) return;
      controls.start(event);
    },
  };
}

/** مقبض الورقة ورأسها: الخطّ القصير في أعلاها (زينة) وسطر العنوان وزرّ الإغلاق. `touch-none` كي لا يمرّر المتصفح الصفحة بدل السحب. */
export function SheetGrab({ drag, children }: { drag: ReturnType<typeof useSheetDrag>; children: ReactNode }) {
  return (
    <div onPointerDown={drag.start} className="flex shrink-0 touch-none select-none flex-col">
      <span aria-hidden="true" className="mx-auto mb-1 mt-2.5 h-[5px] w-10 rounded-pill bg-ink-2/50" />
      <div className="flex items-center gap-2.5 pb-3 pe-2 ps-5 pt-1">{children}</div>
    </div>
  );
}
