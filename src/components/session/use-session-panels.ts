"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Session, SessionSnapshot } from "@becan/player";
import type { Stage as StageEngine } from "@becan/stage";
import type { AskFlow, AskState } from "@/lib/session/ask-flow";
import { placeKey } from "@/lib/session/screen-snapshot";
import { shownSlide, slideFileUrl, type SlidePage } from "@/lib/session/slides";
import { isVoiceBusy } from "./ask-composer";
import { focusAskOrPause } from "./focus-fallback";
import type { SessionActions } from "./session-controls";
import type { OutlineActions } from "./session-outline";
import type { SlidesView } from "./slides-pane";
import type { StageHandle } from "./stage-frame";
import type { Arrangement } from "./use-session-layout";

/* The state of the running lesson's panels (chat, slides, index) and the stage handlers, assembled by `useSessionScreen` (`use-session-screen.tsx`) into the screen model. */

/**
 * The chat panel (opened from «اسأل» (Ask)): it opens on its own when the student taps a part of the stage, when a new line reaches the chat, and when the «اسأل» (Ask) status has something the
 * student must see or press (`alert`: a failure, or the answer waiting for a tap to be heard), and it folds on its own when the discussion ends. It does not cover the stage: the live answer is
 * drawn on it (W5). The spoken question lives in the panel (its recorder takes the place of the typing row): while it is open the panel is not folded from under it.
 *
 * `panel` is the chat panel in the current arrangement: it takes focus when opened from «اسأل» (Ask) while the typing box is disabled.
 */
export function useChatPanel(
  flow: AskFlow | null,
  askState: AskState,
  snapshot: SessionSnapshot | null,
  panel: RefObject<HTMLElement | null>,
  alert: string | null = null,
) {
  const [open, setOpen] = useState(false);
  const chip = snapshot?.chip ?? null;
  const discussing = (snapshot?.discussion ?? null) !== null;
  const [seen, setSeen] = useState({ turns: 0, chip: null as typeof chip, discussing: false, alert: null as typeof alert });
  if (askState.turns.length !== seen.turns || chip !== seen.chip || discussing !== seen.discussing || alert !== seen.alert) {
    if (askState.turns.length > seen.turns || (chip !== null && chip !== seen.chip) || (alert !== null && alert !== seen.alert)) setOpen(true);
    else if ((seen.discussing && !discussing) || (askState.turns.length === 0 && seen.turns > 0)) setOpen(false);
    setSeen({ turns: askState.turns.length, chip, discussing, alert });
  }
  const voiceBusy = isVoiceBusy(askState);
  const shown = open || voiceBusy;

  const opener = useRef<HTMLElement | null>(null);
  const focusInput = useRef(false);
  /* Where focus returns when the panel closes: whoever opened it, or `steady` («اسأل» (Ask) then «وقّف» (Pause)). It is resolved after the paint: on an upright screen the bar below
     the sheet is out of focus (`inert`) until it closes, and beside the board «اسأل» is only drawn once the panel is gone. A new opening forgets what came before */
  const refocus = useRef<HTMLElement | "steady" | null>(null);
  const heldRef = useHeldInside(panel);
  useEffect(() => {
    if (shown) {
      refocus.current = null;
      /* Opening the panel from «اسأل» (Ask) is an intent to ask: focus goes to the typing box (which pauses the explanation and readies the tutor); if the box is disabled (a cap), to the panel */
      if (focusInput.current) {
        const input = panel.current?.querySelector<HTMLElement>('[data-ask="input"]:not(:disabled)');
        (input ?? panel.current)?.focus();
      }
    } else {
      const target = refocus.current;
      const inside = heldRef.current;
      refocus.current = null;
      heldRef.current = null;
      if (target) {
        if (target !== "steady" && target.isConnected) target.focus();
        else focusAskOrPause();
      } else if (inside && lostWith(inside)) {
        /* It folded on its own (the discussion ended from the tutor or by timeout, or the chat was emptied) and focus was in it: to «اسأل» (Ask), not to `body` */
        focusAskOrPause();
      }
    }
    focusInput.current = false;
  }, [shown, panel, heldRef]);

  /* The draft lives in the screen, not in the box: it stays if the panel is closed and opened */
  const [draft, setDraft] = useState("");

  /* Closing the panel by hand (×, Escape, drag, «اسأل» (Ask)): the selected slide is cleared, so it is not sent while unseen with a later voice question, and an open spoken
     question is cancelled because its recorder disappears with the panel. Focus goes to whoever opened it, otherwise (it opened on its own from a tap on the stage) to «اسأل», otherwise «وقّف» (Pause) */
  const close = () => {
    if (snapshot?.chip) flow?.removeChip();
    if (voiceBusy) flow?.cancelVoice();
    setOpen(false);
    refocus.current = opener.current ?? "steady";
    opener.current = null;
  };

  return {
    shown,
    /** A spoken question is in progress */
    voiceBusy,
    draft,
    setDraft,
    close,
    /** «اسأل» (Ask): opens the panel with focus on the typing box, or closes it */
    toggle: (from: HTMLElement) => {
      if (shown) {
        close();
        return;
      }
      opener.current = from;
      focusInput.current = true;
      setOpen(true);
    },
    /** «كمّل» (Continue) in the panel: the discussion ends and the panel folds with it, so focus goes to «اسأل» (Ask), not `body`. The panel stays (a spoken question, or no discussion), so nothing happens */
    continued: () => {
      if (discussing && !voiceBusy) refocus.current = "steady";
    },
  };
}

/**
 * The last element inside the panel that took focus and still has it (or that left the page while having it); null if focus later went somewhere other than the panel. It is how, after
 * the panel folds on its own, we know whether focus was in it: when an element is removed while focused, focus falls to `body` with no `focusin`, and whether
 * `focusout` fires then differs between browsers. So `focusout` here clears it only if the element stays in the page and is focusable and focus is not on it
 * (the student clicked outside it), and that is checked in a microtask: after the commit that removed the element, if that was the cause. An element disabled while it had
 * focus («أرسل» (Send) after sending, and the box at the answer cap) fires `focusout` too while remaining in the page: focus was lost but the student did not leave.
 */
function useHeldInside(panel: RefObject<HTMLElement | null>) {
  const held = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      held.current = target && panel.current?.contains(target) ? target : null;
    };
    const onFocusOut = (event: FocusEvent) => {
      const left = held.current;
      if (left === null || event.target !== left) return;
      queueMicrotask(() => {
        if (held.current === left && left.isConnected && !left.matches(":disabled") && document.activeElement !== left) held.current = null;
      });
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, [panel]);
  return held;
}

/** Focus fell because `element` went away (to `body`), or is still on it while it goes away */
function lostWith(element: HTMLElement): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || active === element;
}

/**
 * The slides: the source page from the core (the previous one stays during a fetch so «لا سلايدات» (No slides) does not flash), and what the student chose in them (`SlidesView`): Following, the open
 * sheet and the large slide. They are here and not in the viewer, because Following stays off when a topic brings another file.
 *
 * `covered`: the slides have no place now (the full-screen board, or an upright phone's Checkpoint) or the chat is over them. What was open over the page (a sheet, the large slide) closes with
 * it, so it does not come back by itself later.
 */
export function useSlidesState(snapshot: SessionSnapshot | null, source: { jsonOrigin: string; courseSlug: string; chapterNo: number }, covered: boolean) {
  const [slide, setSlide] = useState<SlidePage | null>(null);
  const [following, setFollowing] = useState(true);
  const [large, setLarge] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const next = shownSlide(slide, snapshot);
  if (next?.file !== slide?.file || next?.page !== slide?.page) {
    setSlide(next);
    /* The large slide is a page of the file that went */
    if (next?.file !== slide?.file) setLarge(null);
  }
  if (covered && (large !== null || open)) {
    setLarge(null);
    setOpen(false);
  }
  const view = useMemo<SlidesView>(() => ({ following, setFollowing, large, setLarge, open, setOpen }), [following, large, open]);
  return {
    slide,
    url: slide ? slideFileUrl(source.jsonOrigin, source.courseSlug, source.chapterNo, slide.file) : null,
    view,
  };
}

/**
 * The index: changing the arrangement closes it (its shape is a sheet, or a column and a floating panel, depending on the arrangement, so it does not open in the other shape on its own; every change closes it, even between
 * two arrangements with the same shape), and it does not stay open over the disconnection bar or after the lesson ends
 * (`navigable`). A jump the core rejected (for example a topic deleted after a republish) is told in the bar as long as the position has not changed (`jumpFailed`).
 */
export function useOutlineState(
  arrangement: Arrangement,
  snapshot: SessionSnapshot | null,
  navigable: boolean,
  actions: SessionActions,
  session: RefObject<Session | null>,
) {
  const [open, setOpen] = useState(false);
  const [seenArrangement, setSeenArrangement] = useState(arrangement);
  if (seenArrangement !== arrangement) {
    setSeenArrangement(arrangement);
    setOpen(false);
  }
  if (open && snapshot && !navigable) setOpen(false);
  const opener = useRef<HTMLElement | null>(null);
  const openFrom = (from: HTMLElement) => {
    opener.current = from;
    setOpen(true);
  };

  const place = placeKey(snapshot?.lesson, snapshot?.topic);
  const [jumpFailedAt, setJumpFailedAt] = useState<string | null>(null);
  const outlineActions = useMemo<OutlineActions>(() => ({
    jump: (to) => {
      const from = session.current?.snapshot();
      setJumpFailedAt(null);
      void actions.jump(to).then((ok) => {
        if (!ok) setJumpFailedAt(placeKey(from?.lesson, from?.topic));
      });
    },
    setPace: actions.setPace,
    restartTopic: actions.restartTopic,
  }), [actions, session]);

  return {
    open,
    setOpen,
    openFrom,
    /** The index button: opens it and remembers who opened it (focus returns to it when it closes), or closes it */
    toggle: (from: HTMLElement) => {
      if (open) setOpen(false);
      else openFrom(from);
    },
    opener: () => opener.current,
    actions: outlineActions,
    jumpFailed: jumpFailedAt === place,
  };
}

/**
 * Tapping the stage and the hand pointer over its tappable parts: the pointer is for the mouse alone (no pointer on touch), once per frame, and the style
 * is set on the element directly so the screen is not re-rendered on every movement. `tappable` is the tap rule: without live answers (W8) a tap does nothing except choose an
 * answer to the comprehension question (the core counts it as a tap on the stage).
 */
export function useStageHandlers(
  svg: SVGSVGElement,
  engine: RefObject<StageEngine | null>,
  session: RefObject<Session | null>,
  tappable: boolean,
): StageHandle {
  const hover = useRef<{ x: number; y: number } | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return {
    svg,
    handlers: {
      onPointerMove: (event) => {
        if (event.pointerType !== "mouse") return;
        hover.current = tappable ? { x: event.clientX, y: event.clientY } : null;
        if (!frame.current) {
          frame.current = requestAnimationFrame(() => {
            frame.current = 0;
            const point = hover.current;
            paintCursor(svg, point !== null && Boolean(engine.current?.tapAt(point.x, point.y)));
          });
        }
      },
      onPointerLeave: () => {
        hover.current = null;
        cancelAnimationFrame(frame.current);
        frame.current = 0;
        paintCursor(svg, false);
      },
      onClick: (event) => {
        if (tappable) session.current?.handleTap(event.clientX, event.clientY);
      },
    },
  };
}

/** The hand pointer on the stage: on the element directly, not through React state */
function paintCursor(svg: SVGSVGElement, pointer: boolean) {
  svg.style.cursor = pointer ? "pointer" : "";
}
