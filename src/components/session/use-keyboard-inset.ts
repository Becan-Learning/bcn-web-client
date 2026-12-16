import { useEffect, type RefObject } from "react";

/** The browser's own bars change the visible height by less than this; an on-screen keyboard by more (pixels) */
const KEYBOARD_MIN = 120;

/* The on-screen keyboard covers the bottom of the page without shrinking it: the browser shrinks only the visual viewport, and may scroll it to show the focused box. While the chat is open the
   session's shell takes the visible height and place (`--visible-height`, `--visible-top`) with `data-keyboard` on it, and `session-layout.css` does the rest: the history hides, the Stage and the
   message box stay, and the Stage gets smaller only if they do not fit. Written on the element, not in React state, so the screen is not drawn again on every step of the keyboard's motion.
   Pinching to zoom shrinks the visual viewport too: that is not a keyboard. */
export function useKeyboardInset(inside: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const shell = inside.current?.closest<HTMLElement>('[data-surface="session"]');
    if (!viewport || !shell) return;
    const clear = () => {
      shell.removeAttribute("data-keyboard");
      shell.style.removeProperty("--visible-height");
      shell.style.removeProperty("--visible-top");
    };
    const update = () => {
      const open = viewport.scale <= 1.01 && window.innerHeight - viewport.height > KEYBOARD_MIN;
      if (!open) {
        clear();
        return;
      }
      shell.style.setProperty("--visible-height", `${Math.round(viewport.height)}px`);
      shell.style.setProperty("--visible-top", `${Math.round(viewport.offsetTop)}px`);
      shell.setAttribute("data-keyboard", "");
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      clear();
    };
  }, [inside]);
}
