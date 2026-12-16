import { useCallback, useEffect, useRef, useState } from "react";

/** How far outside the list a slide is already drawn, on both axes: it is ready before the student reaches it */
const NEAR = "600px";

/** A callback ref per card, and the pages whose cards are near the list's view: those alone are drawn (a long file drawn whole takes more canvas memory than a phone gives a page), and a card that
    goes far gives its drawing back. Each card keeps its size without its drawing, so nothing moves. There is one observer per list (its root is the list itself, the card's parent), recreated if
    the list changes. */
export function useNearPages() {
  const [near, setNear] = useState<ReadonlySet<number>>(() => new Set());
  const observer = useRef<{ root: Element; io: IntersectionObserver } | null>(null);
  const observe = useCallback((item: HTMLElement | null) => {
    const root = item?.parentElement;
    if (!item || !root) return;
    if (observer.current?.root !== root) {
      observer.current?.io.disconnect();
      const io = new IntersectionObserver(
        (entries) => {
          setNear((prev) => {
            const next = new Set(prev);
            for (const entry of entries) {
              const page = Number((entry.target as HTMLElement).dataset.page);
              if (entry.isIntersecting) next.add(page);
              else next.delete(page);
            }
            return next.size === prev.size && [...next].every((page) => prev.has(page)) ? prev : next;
          });
        },
        { root, rootMargin: NEAR },
      );
      observer.current = { root, io };
    }
    const { io } = observer.current;
    io.observe(item);
    return () => io.unobserve(item);
  }, []);
  useEffect(() => () => observer.current?.io.disconnect(), []);
  return [near, observe] as const;
}

/** The card's ref that observes it */
export type ObserveItem = ReturnType<typeof useNearPages>[1];
