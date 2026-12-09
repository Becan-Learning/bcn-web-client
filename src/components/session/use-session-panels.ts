"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Session, SessionSnapshot } from "@becan/player";
import type { Stage as StageEngine } from "@becan/stage";
import type { AskFlow, AskState } from "@/lib/session/ask-flow";
import { placeKey } from "@/lib/session/screen-snapshot";
import { shownSlide, slideFileUrl, type SlidePage } from "@/lib/session/slides";
import { isVoiceBusy } from "./ask-chat";
import { focusAskOrPause } from "./focus-fallback";
import type { SessionActions } from "./session-controls";
import type { OutlineActions } from "./session-outline";
import type { StageHandle } from "./stage-frame";
import type { Arrangement } from "./use-session-layout";

/* حالة ألواح الحصة الجارية (المحادثة، السلايدات، الفهرس) ومعالجات المسرح، يركّبها `useSessionScreen` (`use-session-screen.tsx`) في نموذج الشاشة. */

/**
 * لوح المحادثة (يُفتح من «اسأل»): ينفتح وحده حين ينقر الطالب جزءًا من المسرح أو يصل سطر جديد إلى المحادثة، ويُطوى وحده حين
 * ينتهي النقاش. لا يغطّي المسرح: الإجابة الحيّة تُرسم عليه (W5). السؤال المنطوق يعيش في اللوح (مسجّله يحلّ محلّ صفّ الكتابة):
 * ما دام مفتوحًا لا يُطوى اللوح من تحته.
 *
 * `panel` لوح المحادثة في الترتيب الحالي: يأخذ التركيز حين يُفتح من «اسأل» وصندوق الكتابة معطّل.
 */
export function useChatPanel(flow: AskFlow | null, askState: AskState, snapshot: SessionSnapshot | null, panel: RefObject<HTMLElement | null>) {
  const [open, setOpen] = useState(false);
  const chip = snapshot?.chip ?? null;
  const discussing = (snapshot?.discussion ?? null) !== null;
  const [seen, setSeen] = useState({ turns: 0, chip: null as typeof chip, discussing: false });
  /* `wide`: «كل السلايدات» في البطاقة الصغيرة يعيد اللوح فوق المحادثة (تُطوى إلى رأسها). كل فتح للمحادثة يعيدها: سطر جديد،
     ونقرة على المسرح، و«اسأل»؛ وإغلاقها ينسى الطلب فلا تعود مطويّةً في الفتح التالي */
  const [slidesFirst, setSlidesFirst] = useState(false);
  if (askState.turns.length !== seen.turns || chip !== seen.chip || discussing !== seen.discussing) {
    if (askState.turns.length > seen.turns || (chip !== null && chip !== seen.chip)) {
      setOpen(true);
      setSlidesFirst(false);
    } else if ((seen.discussing && !discussing) || (askState.turns.length === 0 && seen.turns > 0)) setOpen(false);
    setSeen({ turns: askState.turns.length, chip, discussing });
  }
  const voiceBusy = isVoiceBusy(askState);
  const shown = open || voiceBusy;

  const opener = useRef<HTMLElement | null>(null);
  const focusInput = useRef(false);
  /* إلى أين يعود التركيز حين يُغلق اللوح: من فتحه، أو `steady` («اسأل» ثم «وقّف»). يُحلّ بعد الرسم: على `compact` الشريط تحت
     الورقة خارج التركيز (`inert`) حتى تُغلق، وبملء الشاشة لا يُرسم «اسأل» إلا بعد زوال اللوح. فتحٌ جديد ينسى ما سبقه */
  const refocus = useRef<HTMLElement | "steady" | null>(null);
  const heldRef = useHeldInside(panel);
  useEffect(() => {
    if (shown) {
      refocus.current = null;
      /* فتح اللوح من «اسأل» نيّة سؤال: التركيز إلى صندوق الكتابة (وهو ما يوقف الشرح ويجهّز المدرّس)؛ وإن تعطّل الصندوق (سقف) إلى اللوح */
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
        /* طُوي وحده (انتهى النقاش من المدرّس أو بالمهلة، أو أُفرغت المحادثة) والتركيز كان فيه: إلى «اسأل» لا إلى `body` */
        focusAskOrPause();
      }
    }
    focusInput.current = false;
  }, [shown, panel, heldRef]);

  /* المسوّدة في الشاشة لا في الصندوق: تبقى إن أُغلق اللوح وفُتح */
  const [draft, setDraft] = useState("");

  /* إغلاق اللوح باليد (×، Escape، السحب، «اسأل»): السلايد المحدَّد يُزال، فلا يُرسل وهو لا يُرى مع سؤال بالصوت لاحق، وسؤال منطوق
     مفتوح يُلغى لأن مسجّله يزول معه. والتركيز إلى من فتحه، وإلا (فُتح وحده بنقرة على المسرح) إلى «اسأل»، وإلا «وقّف» */
  const close = () => {
    if (snapshot?.chip) flow?.removeChip();
    if (voiceBusy) flow?.cancelVoice();
    setOpen(false);
    setSlidesFirst(false);
    refocus.current = opener.current ?? "steady";
    opener.current = null;
  };

  return {
    shown,
    /** سؤال منطوق جارٍ */
    voiceBusy,
    /** `wide`: الطالب طلب السلايدات فوق المحادثة. سؤال منطوق جارٍ يُبقي المحادثة مفتوحة فوقها */
    slidesFirst: slidesFirst && !voiceBusy,
    draft,
    setDraft,
    close,
    /** «اسأل»: يفتح اللوح والتركيز إلى صندوق الكتابة، أو يغلقه */
    toggle: (from: HTMLElement) => {
      if (shown) {
        close();
        return;
      }
      opener.current = from;
      focusInput.current = true;
      setSlidesFirst(false);
      setOpen(true);
    },
    /** «كمّل» في اللوح: النقاش ينتهي واللوح ينطوي معه، فالتركيز إلى «اسأل» لا إلى `body`. يبقى اللوح (سؤال منطوق، أو لا نقاش) فلا شيء */
    continued: () => {
      if (discussing && !voiceBusy) refocus.current = "steady";
    },
    showSlides: () => setSlidesFirst(true),
    expand: () => setSlidesFirst(false),
  };
}

/**
 * آخر عنصر داخل اللوح أخذ التركيز وما زال عليه (أو زال من الصفحة وهو عليه)؛ null إن ذهب التركيز بعده إلى غير اللوح. به يُعرف بعد
 * أن يُطوى اللوح وحده هل كان التركيز فيه: حين يُزال عنصر وهو على التركيز يسقط التركيز إلى `body` بلا `focusin`، وهل يُطلق
 * `focusout` حينها يختلف بين المتصفحات. فـ`focusout` هنا لا يمسح إلا إن بقي العنصر في الصفحة قابلًا للتركيز والتركيز ليس عليه
 * (الطالب نقر خارجه)، ويُفحص ذلك في مهمة صغرى: بعد أن ينتهي الإيداع الذي أزال العنصر إن كان هو السبب. عنصرٌ عُطّل وهو على
 * التركيز («أرسل» بعد الإرسال، والصندوق عند سقف الإجابات) يُطلق `focusout` كذلك وهو باقٍ في الصفحة: التركيز ضاع ولم يغادر الطالب.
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

/** التركيز سقط مع زوال `element` (إلى `body`)، أو ما زال عليه وهو يزول */
function lostWith(element: HTMLElement): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || active === element;
}

/**
 * السلايدات مفتوحة أول الحصة: صفحة المصدر من النواة، والسابقة تبقى أثناء جلبٍ فلا تومض «لا سلايدات». `hidden` حين لا مكان لها
 * في الترتيب (على `compact` سؤال الفهم يأخذ مكانها، ولا مكان لها بجانب السبورة بملء الشاشة).
 */
export function useSlidesState(snapshot: SessionSnapshot | null, source: { jsonOrigin: string; courseSlug: string; chapterNo: number }, hidden: boolean) {
  const [open, setOpen] = useState(true);
  const [slide, setSlide] = useState<SlidePage | null>(null);
  const next = shownSlide(slide, snapshot);
  if (next?.file !== slide?.file || next?.page !== slide?.page) setSlide(next);
  return {
    open,
    shown: open && !hidden,
    slide,
    url: slide ? slideFileUrl(source.jsonOrigin, source.courseSlug, source.chapterNo, slide.file) : null,
    toggle: () => setOpen((value) => !value),
    /** زرّ الإخفاء في رأس اللوح يزول بالضغط عليه: التركيز إلى زرّ «السلايدات» في الشريط */
    hide: () => {
      setOpen(false);
      document.querySelector<HTMLElement>('[data-tool="slides"]:not(:disabled)')?.focus();
    },
  };
}

/**
 * الفهرس: تبدّل الترتيب يُغلقه (شكله ورقة أو عمود ولوح طافٍ بحسب الترتيب، فلا يُفتح بالشكل الآخر وحده؛ وكل تبدّل يُغلقه، ولو بين
 * ترتيبين بالشكل نفسه)، ولا يبقى مفتوحًا فوق شريط الانقطاع ولا بعد نهاية الحصة
 * (`navigable`). قفزة رفضتها النواة (مثلًا موضوع حُذف بعد إعادة النشر) تُقال في الشريط ما دام الموضع لم يتغيّر (`jumpFailed`).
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
    /** زرّ الفهرس: يفتحه ويحفظ من فتحه (يعود إليه التركيز حين يُغلق)، أو يغلقه */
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
 * النقر على المسرح ومؤشّر اليد فوق أجزائه القابلة للنقر: المؤشّر بالفأرة وحدها (لا مؤشّر على اللمس)، بإطار واحد في كل رسم، والنمط
 * على العنصر مباشرةً فلا يُعاد رسم الشاشة مع كل حركة. `tappable` قاعدة النقر: بلا إجابات حيّة (W8) لا يفعل النقر شيئًا إلا اختيار
 * جواب سؤال الفهم (النواة تعدّه نقرًا على المسرح).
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

/** مؤشّر اليد على المسرح: على العنصر مباشرةً لا بحالة React */
function paintCursor(svg: SVGSVGElement, pointer: boolean) {
  svg.style.cursor = pointer ? "pointer" : "";
}
