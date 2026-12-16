import { useLayoutEffect, useState } from "react";

/** `wide`: do the situation buttons drop to a second line? When their natural width (the sum of their widths and gaps) exceeds what remains on the start side after
    the status. Everything that enters the measurement is unaffected by the drop itself (the buttons' natural widths, the start side's width, and the status width), so the decision is a function of
    the measurements alone: the observer is told the same measurements again, so it comes out with the same answer and there is no flicker. One observer measures whenever the bar's size, the
    capsule's, or a button's in it changes, and the elements are re-observed whenever any of them changes (they are state, not a `ref`: the capsule is moved to another parent by the drop, so it mounts
    anew, and the bar becomes the dock after another layout or after the disconnection bar) or the buttons change (`buttons`, their keys). A detached element reads
    as zero width, so it is not observed. Outside `wide` no bar is measured, so nothing happens. */
export function useStacked(
  grid: HTMLDivElement | null,
  capsule: HTMLDivElement | null,
  beside: HTMLElement | null,
  buttons: string,
): boolean {
  const [stacked, setStacked] = useState(false);
  useLayoutEffect(() => {
    const side = beside?.parentElement;
    if (!grid || !capsule || !beside || !side) return;
    const measure = () => {
      const px = (value: string) => parseFloat(value) || 0;
      const kids = [...capsule.children] as HTMLElement[];
      const natural = kids.reduce((width, kid) => width + kid.offsetWidth, 0) + px(getComputedStyle(capsule).columnGap) * Math.max(0, kids.length - 1);
      setStacked(natural > side.clientWidth - beside.scrollWidth - px(getComputedStyle(side).columnGap));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    for (const element of [grid, capsule, beside, ...capsule.children]) observer.observe(element);
    return () => observer.disconnect();
  }, [grid, capsule, beside, buttons]);
  return stacked;
}
