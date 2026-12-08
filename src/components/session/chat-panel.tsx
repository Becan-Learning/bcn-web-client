"use client";

import { useEffect, type ReactNode, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { CloseIcon } from "@/components/becan/icons";
import type { ChatModel } from "./session-screen";
import { SheetGrab, useSheetDrag } from "./sheet-grab";
import type { Arrangement } from "./use-session-layout";

/* لوح المحادثة («اسأل المدرّس»): رأسه (العنوان، والباقي من الإجابات الحيّة، والإغلاق)، والمحادثة، وفي أسفله «كمّل» حين يعرضه النقاش
   (الكهرماني الوحيد حينها) وصندوق الكتابة. يأخذ التركيز حين يُفتح وصندوق الكتابة معطّل (`panel`)، ويُغلق بـEscape. شكله من الترتيب:
   الورقة (`compact`) شجرةٌ أخرى (مقبض السحب وحركة الصعود) فتُختار في JS، وما سواها أصناف بمتغيّرات الترتيب:

   - `wide`: لوحٌ في العمود الجانبي فوق السلايدات، يُطوى إلى رأسه حين يطلب الطالب السلايدات فوقه (`collapsed`).
   - `compact`: ورقة من الأسفل تقف تحت السبورة فتغطّي ما تحتها وتبقى الإجابة الحيّة المرسومة ظاهرة؛ تُسحب من رأسها إلى الأسفل
     لتُغلق، وتبقى فوق لوحة المفاتيح. حالة «اسأل» في أسفلها لأنها تغطّي الشريط.
   - `board`: عمود بجانب السبورة بملء الشاشة (أو تحتها رأسيًا) مكان أزرارها، وحالة «اسأل» في أسفله كذلك. */

export function ChatPanel({
  chat,
  arrangement,
  panel,
  status,
  className,
}: {
  chat: ChatModel;
  arrangement: Arrangement;
  panel: RefObject<HTMLElement | null>;
  /** حالة «اسأل» حين لا تُقال في غير اللوح */
  status: ReactNode;
  /** موضعه في شبكة الشاشة */
  className: string;
}) {
  const t = useTranslations("Session");
  const sheet = arrangement === "compact";
  const drag = useSheetDrag(chat.close);
  useKeyboardInset(panel, sheet);
  const collapsed = arrangement === "wide" && chat.collapsed;

  const heading = (
    <>
      <div className="flex min-w-0 flex-1 flex-col leading-snug">
        <h2 className="text-base font-semibold text-ink">{t("ask.form")}</h2>
        {chat.leftText ? <p className="text-sm text-ink-2">{chat.leftText}</p> : null}
      </div>
      {/* السلايدات فوق المحادثة المطويّة: زرّ يعيدها */}
      {collapsed ? (
        <button
          type="button"
          onClick={chat.expand}
          className="inline-flex h-11 shrink-0 items-center rounded-pill border border-line px-3.5 text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          {t("showChat")}
        </button>
      ) : null}
      <button
        type="button"
        onClick={chat.close}
        aria-label={t("closeChat")}
        title={t("closeChat")}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface"
      >
        <CloseIcon className="h-5 w-5" />
      </button>
    </>
  );

  return (
    <motion.section
      ref={panel}
      {...(sheet ? drag.sheet : {})}
      data-state={sheet ? "open" : undefined}
      tabIndex={-1}
      aria-label={t("chat")}
      onKeyDown={(event) => {
        /* Escape داخل اللوح يغلقه (ما لم يستهلكه عنصر فيه، كقائمة مفتوحة) */
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          chat.close();
        }
      }}
      className={`flex min-h-0 flex-col focus-visible:outline-offset-[-2px] ${className} ${
        sheet
          ? "bcn-sheet relative z-20 h-[max(calc(100%-var(--keyboard,0px)),14rem)] mb-[var(--keyboard,0px)] self-end rounded-t-[1.5rem] bg-surface-3 shadow-lift"
          : `overflow-hidden rounded-lg animate-board-in wide:border wide:border-line wide:bg-panel board:bg-surface-3 ${collapsed ? "wide:shrink-0" : "wide:flex-1"}`
      }`}
    >
      {sheet ? (
        <SheetGrab drag={drag}>{heading}</SheetGrab>
      ) : (
        <div className={`flex shrink-0 items-center wide:gap-3 wide:py-3 wide:pe-2.5 wide:ps-5 board:gap-2 board:py-1.5 board:pe-1.5 board:ps-4 ${collapsed ? "" : "border-b border-line"}`}>
          {heading}
        </div>
      )}
      {collapsed ? null : (
        <>
          {chat.transcript("flex-1 compact:min-h-16 compact:border-t compact:border-line compact:px-4 compact:py-3.5 wide:min-h-16 wide:px-5 wide:py-4 board:min-h-12 board:px-4 board:py-3")}
          <div className="flex shrink-0 flex-col gap-2.5 border-t border-line compact:px-4 compact:pt-2.5 compact:pb-[max(1rem,env(safe-area-inset-bottom))] wide:px-5 wide:pb-4 wide:pt-3.5 board:px-3 board:pb-3 board:pt-2.5">
            {status ? <div className="contents text-center text-[0.8125rem] leading-snug text-ink-2">{status}</div> : null}
            {chat.continueHere ? (
              <button
                type="button"
                onClick={chat.onContinue}
                className={`inline-flex min-h-12 items-center justify-center rounded-pill px-6 text-[0.9375rem] font-semibold transition-colors ${
                  /* سؤال منطوق جارٍ: «أرسل سؤالك» في المسجّل هو الكهرماني الوحيد، فـ«كمّل» محدّد الإطار */
                  chat.recording ? "border border-line text-ink hover:bg-surface" : "bg-pressable text-on-pressable hover:bg-pressable/90"
                }`}
              >
                {t("continue")}
              </button>
            ) : null}
            {chat.composer}
          </div>
        </>
      )}
    </motion.section>
  );
}

/* لوحة المفاتيح على الجوال تغطّي أسفل الصفحة ولا تصغّرها (المتصفح يصغّر منفذ الرؤية وحده): ارتفاعها متغيّر CSS على الورقة
   (`--keyboard`) فترتفع فوقها وصندوق الكتابة ظاهر. يُكتب على العنصر مباشرة فلا يُعاد رسم الشاشة مع كل تغيّر. */
function useKeyboardInset(target: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = target.current;
    if (!enabled || !viewport || !element) return;
    const update = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      element.style.setProperty("--keyboard", `${Math.round(inset)}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      element.style.removeProperty("--keyboard");
    };
  }, [target, enabled]);
}
