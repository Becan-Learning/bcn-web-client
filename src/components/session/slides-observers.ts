"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* ما تشترك فيه أشكال لوح السلايدات وتكبيره من القياس والرسم الكسول (`slides-pdf.tsx`). */

/* عرض العنصر وارتفاعه بمرجع نداء — React 19 يقبل دالّة تنظيف منه. المرجع ثابت الهوية (`useCallback`): مرجعٌ جديد في كل رسم يفكّ
   المراقب ويعيد إنشاءه مع كل لقطة تعيد رسم اللوح */
export function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** مقاس عنصر (`useSize`) ومرجعه */
export type SizeRef = ReturnType<typeof useSize>[0];
export type Size = ReturnType<typeof useSize>[1];

/** مرجع نداء لكل بطاقة: يُرسم السلايد حين تقترب بطاقته من المرأى (بهامش 600px في المحورين) ولا يُفكّ بعدها فلا يُعاد رسمه عند
    الرجوع. كل بطاقة تُرصد حين تُركَّب، فتُرصد بطاقات تأتي بعد قياس متأخر (شريط `panel` لا يُرسم قبل أن يُعرف عرضه) أو بعد تبدّل
    الشكل. المراقب واحد لكل قائمة (جذره القائمة نفسها، أبو البطاقة)، ويُعاد إنشاؤه إن تبدّلت القائمة. */
export function useSeenPages() {
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set());
  const observer = useRef<{ root: Element; io: IntersectionObserver } | null>(null);
  const observe = useCallback((item: HTMLElement | null) => {
    const root = item?.parentElement;
    if (!item || !root) return;
    if (observer.current?.root !== root) {
      observer.current?.io.disconnect();
      const io = new IntersectionObserver(
        (entries) => {
          const fresh = entries.filter((e) => e.isIntersecting).map((e) => Number((e.target as HTMLElement).dataset.page));
          if (fresh.length === 0) return;
          setSeen((prev) => {
            if (fresh.every((p) => prev.has(p))) return prev;
            const next = new Set(prev);
            fresh.forEach((p) => next.add(p));
            return next;
          });
        },
        { root, rootMargin: "600px" },
      );
      observer.current = { root, io };
    }
    const { io } = observer.current;
    io.observe(item);
    return () => io.unobserve(item);
  }, []);
  useEffect(() => () => observer.current?.io.disconnect(), []);
  return [seen, observe] as const;
}

/** مرجع البطاقة الذي يرصدها للرسم الكسول */
export type ObserveItem = ReturnType<typeof useSeenPages>[1];
