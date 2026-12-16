import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { centerDelta } from "@/lib/session/slides";

/** A scroll this soon after a gesture of the student on the feed is the student's (milliseconds) */
const GESTURE_MS = 500;
/** The keys that scroll a list, or move focus to a card outside the view (and the browser scrolls to it) */
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " ", "Tab"]);

/** Where the feed is, independent of the size of its cards: the card nearest the middle, and how far its middle is from the list's, in card sizes */
type Place = { page: number; x: number; y: number };

/**
 * The feed's scrolling. While `following`, it scrolls to the current slide when the slide or the topic changes; a scroll by the student turns Following off (`onStudentScroll`), and from then on
 * nothing moves the feed: when its size changes (a rotation, the strip becoming the rail, a window resize) it stays at the place the student left it.
 *
 * **Whose scroll it is** is read from the gesture before it, not from the scroll: a wheel, a finger that moves, a key that scrolls, or the pointer held on the list itself (its scrollbar). The feed's
 * own scrolling, smooth or not, and the scroll events the browser fires when the list or its pages change size have no gesture before them, so they never turn Following off. (Comparing the position
 * with the one asked for does not tell them apart: a smooth scroll passes through every position in between, and a resize moves the list with no one asking.)
 *
 * Positions are differences between rectangles, so the same code runs down the rail and along the strip, and in Arabic, where a horizontal list scrolls to negative positions.
 */
export function useFeedScroll({ now, topic, following, onStudentScroll, size }: {
  /** The slide the explanation is on; null before there is one */
  now: number | null;
  /** The current topic's pages: their identity changes with the topic, so a topic that starts on the same slide brings the feed back to it */
  topic: readonly number[];
  following: boolean;
  onStudentScroll: () => void;
  /** Everything the cards' positions follow from (the list's size, a card's size, the direction of the list) as one key; empty while the list is not laid out */
  size: string;
}) {
  const [list, setList] = useState<HTMLOListElement | null>(null);
  const place = useRef<Place | null>(null);
  /* The slide and topic the feed last went to, so laying the list out and the change that brought it do not scroll twice */
  const went = useRef<{ now: number; topic: readonly number[] } | null>(null);
  /* Read inside the listeners and the effects below without being what they run for: turning Following on does not scroll by itself (its button does, and «اشرح السلايد» (Explain the slide) waits
     for the slide of the topic it jumps to) */
  const latest = useRef({ following, onStudentScroll, now, topic, size });
  useLayoutEffect(() => {
    latest.current = { following, onStudentScroll, now, topic, size };
  });

  const toPage = useCallback((page: number, behavior: ScrollBehavior, offset = { x: 0, y: 0 }) => {
    const card = list?.querySelector<HTMLElement>(`[data-page="${page}"]`);
    if (!list || !card) return;
    const c = list.getBoundingClientRect();
    const i = card.getBoundingClientRect();
    list.scrollBy({
      top: centerDelta(c.top, c.height, i.top, i.height) - offset.y * i.height,
      left: centerDelta(c.left, c.width, i.left, i.width) - offset.x * i.width,
      behavior: behavior === "smooth" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : behavior,
    });
  }, [list]);

  /* The size changed, or the list was just laid out: with no motion */
  useLayoutEffect(() => {
    if (!list || size === "") return;
    const { following: follows, now: current, topic: currentTopic } = latest.current;
    if (!follows && place.current) toPage(place.current.page, "auto", place.current);
    else if (current !== null) {
      toPage(current, "auto");
      went.current = { now: current, topic: currentTopic };
      place.current ??= placeOf(list);
    }
  }, [list, size, toPage]);

  /* The slide or the topic changed. A feed that has no place yet (the file just opened) starts at the current slide even with Following off: it has to start somewhere, and nothing the student
     left is moved */
  useEffect(() => {
    if (!list || now === null || latest.current.size === "") return;
    if (place.current && !latest.current.following) return;
    if (went.current?.now === now && went.current.topic === topic) return;
    toPage(now, place.current ? "smooth" : "auto");
    went.current = { now, topic };
    place.current ??= placeOf(list);
  }, [list, now, topic, toPage]);

  useEffect(() => {
    if (!list) return;
    let gestureAt = -Infinity;
    let held = false;
    const gesture = () => {
      gestureAt = performance.now();
    };
    const onKey = (event: KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key)) gesture();
    };
    /* On the list itself, not on a card: its scrollbar (a press on a card opens it; a finger that moves from it is `touchmove`) */
    const onDown = (event: PointerEvent) => {
      held = event.target === list;
    };
    const onUp = () => {
      if (held) gesture();
      held = false;
    };
    const onScroll = () => {
      const student = held || performance.now() - gestureAt < GESTURE_MS;
      if (student && latest.current.following) latest.current.onStudentScroll();
      if (student || !latest.current.following) place.current = placeOf(list);
    };
    const passive = { passive: true };
    list.addEventListener("wheel", gesture, passive);
    list.addEventListener("touchmove", gesture, passive);
    list.addEventListener("keydown", onKey);
    list.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    list.addEventListener("scroll", onScroll, passive);
    return () => {
      list.removeEventListener("wheel", gesture);
      list.removeEventListener("touchmove", gesture);
      list.removeEventListener("keydown", onKey);
      list.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      list.removeEventListener("scroll", onScroll);
    };
  }, [list]);

  return {
    listRef: setList,
    list,
    /** To the current slide: the Following button */
    toNow: () => {
      if (now !== null) toPage(now, "smooth");
    },
  };
}

function placeOf(list: HTMLElement): Place | null {
  const c = list.getBoundingClientRect();
  let best: (Place & { distance: number }) | null = null;
  for (const card of list.querySelectorAll<HTMLElement>("[data-page]")) {
    const i = card.getBoundingClientRect();
    if (i.width === 0 || i.height === 0) continue;
    const x = centerDelta(c.left, c.width, i.left, i.width);
    const y = centerDelta(c.top, c.height, i.top, i.height);
    const distance = Math.hypot(x, y);
    if (!best || distance < best.distance) best = { page: Number(card.dataset.page), x: x / i.width, y: y / i.height, distance };
  }
  return best && { page: best.page, x: best.x, y: best.y };
}
