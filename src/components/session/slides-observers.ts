"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* What the slides board's shapes and its enlarging share: measuring and lazy drawing (`slides-pdf.tsx`). */

/* An element's width and height through a callback ref — React 19 accepts a cleanup function from it. The ref has a stable identity (`useCallback`): a new ref on every render disconnects
   the observer and recreates it on every shot that redraws the board */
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

/** An element's size (`useSize`) and its ref */
export type SizeRef = ReturnType<typeof useSize>[0];
export type Size = ReturnType<typeof useSize>[1];

/** A callback ref per card: the slide is drawn when its card nears the viewport (with a 600px margin on both axes) and is not disconnected afterwards, so it is not redrawn on
    return. Each card is observed when it mounts, so cards that arrive after a late measurement (a `panel` strip is not drawn before its width is known) or after the layout
    changes are observed too. There is one observer per list (its root is the list itself, the card's parent), recreated if the list changes. */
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

/** The card's ref that observes it for lazy drawing */
export type ObserveItem = ReturnType<typeof useSeenPages>[1];
