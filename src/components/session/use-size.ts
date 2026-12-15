import { useCallback, useState } from "react";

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
