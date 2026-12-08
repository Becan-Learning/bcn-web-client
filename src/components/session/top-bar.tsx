"use client";

import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { Lang } from "@becan/player";
import { Chevron, ClockIcon, GlobeIcon, WhatsappIcon } from "@/components/becan/icons";
import { whatsappHref } from "@/lib/data/support";

/* الشريط العلوي لشاشة الجلسة في كل ترتيب: قبل أن تُفتح حصة (والشاشة تُرسم على الخادم، فترتيبه بمتغيّرات CSS لا بـJS)، وفي الحصة
   الجارية. لا يتفاعل عدا الخروج والدعم. زرّ الخروج نوعان: يعود إلى المقرر فورًا (قبل أن تُفتح حصة، أو بعد أن انتهت)، و«إنهاء
   الحصة» (`exit="end"`) الذي يمرّ بنافذة التأكيد في الحصة الجارية.

   - `compact`: للتوجّه وحده. الخروج شيفرون الرجوع في البداية، ثم موضع الطالب وعنوان الموضوع (`heading`، في الحصة)، وفي النهاية
     الباقي من الحصة؛ وحين تغطّي المحادثة الشريط السفلي حالة الشرح مكانه. قبل الحصة المقرر والفصل وحالة التجهيز والدعم؛ وفي الحصة
     الدعم ولغة الشرح في ورقة الفهرس.
   - `wide`: صفّ أعرض. الخروج كبسولة بنصّه، ثم المقرر بارزًا والفصل خافتًا؛ وفي النهاية الباقي من الحصة (حبر محايد، لا
     `--error`)، ولغة الشرح تسميةً لا زرًّا (تُقفل عند فتح الحصة)، والدعم كبسولة «مساعدة». حالة الشرح في شريط التحكّم تحت المسرح. */

/** ما يفعله زرّ الخروج: `leave` يترك الشاشة فورًا، و`end` يطلب إنهاء حصة جارية */
type ExitKind = "leave" | "end";

/** ما يُقال عن الشرح: `idle` بلا نصّ (انتظار زرّ)، و`live` الشرح الصوتي، و`paused` وقّفه الطالب،
    و`question` سؤال الفهم ينتظر إجابة، و`connecting` تجهيز، و`cut` تعذّر المتابعة. */
export type Phase = "idle" | "connecting" | "live" | "paused" | "question" | "cut";

/** الحصة الجارية في الشريط */
type InSession = {
  /** موضع الطالب وعنوان الموضوع (`StageHeading`) على `compact`؛ على `wide` فوق المسرح لا هنا */
  heading: ReactNode;
  /** الباقي من الحصة بالثواني (بالدقائق صعودًا)؛ null فلا سطر */
  secondsLeft: number | null;
  /** لغة الشرح المقفلة للحصة */
  language: Lang;
  /** المحادثة تغطّي الشريط السفلي على `compact`: حالة الشرح هنا بدل الوقت */
  chatPhase: Phase | null;
};

/* فقاعة تشير إلى أيقونة الدعم — زخرفية (aria-hidden) تختفي بعد 3 ثوانٍ، والمدخل نفسه له اسم دائم
   لقارئ الشاشة. أسفل الأيقونة ونهايتها على نهاية الأيقونة كي لا تخرج من الشاشة، والسهم وحده
   يتوسّط الأيقونة. */
function SupportHint() {
  const t = useTranslations("Session");
  return (
    <>
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full z-30 flex justify-center">
        <span className="mt-[3px] h-2.5 w-2.5 rotate-45 rounded-[2px] bg-ink" />
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute end-0 top-full z-30 mt-2 whitespace-nowrap rounded-pill bg-ink px-3 py-1.5 text-xs font-bold text-ground shadow-lift"
      >
        {t("supportHint")}
      </span>
    </>
  );
}

const CHIP = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-pill bg-panel px-2.5 text-[0.8125rem] text-ink-2";

export function TopBar({
  phase,
  courseName,
  chapterNo,
  supportHint = false,
  exit = "leave",
  onExit,
  session,
}: {
  /** حالة التجهيز قبل الحصة؛ في الحصة تُقال في شريط التحكّم */
  phase: Phase;
  courseName: string;
  chapterNo: number;
  /** فقاعة تشير إلى الدعم */
  supportHint?: boolean;
  /** أيّ الزرّين يُرسم؛ `end` للحصة الجارية فقط */
  exit?: ExitKind;
  /** `opener` هو الزرّ نفسه: يعود إليه التركيز حين تُغلق نافذة التأكيد */
  onExit: (opener: HTMLElement) => void;
  session?: InSession;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const exitLabel = exit === "end" ? t("end") : t("exit");
  const minutes = session?.secondsLeft ? Math.ceil(session.secondsLeft / 60) : 0;
  const n = (chunks: ReactNode) => <strong className="font-semibold text-ink">{chunks}</strong>;

  return (
    <header className="flex shrink-0 items-center gap-1.5 pb-2 pe-3 ps-1.5 pt-[max(0.625rem,env(safe-area-inset-top))] compact:mx-auto compact:w-full compact:max-w-[44rem] wide:h-[4.25rem] wide:gap-4 wide:border-b wide:border-line wide:px-6 wide:py-0">
      <button
        type="button"
        data-tool="exit"
        onClick={(event) => onExit(event.currentTarget)}
        title={exitLabel}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-panel wide:w-auto wide:gap-2 wide:rounded-pill wide:border wide:border-line wide:pe-4 wide:ps-3 wide:text-sm wide:font-medium"
      >
        <Chevron className="h-5 w-5 ltr:rotate-90 rtl:-rotate-90 wide:h-[18px] wide:w-[18px]" />
        <span className="sr-only wide:not-sr-only">{exitLabel}</span>
      </button>

      {session?.heading}
      {/* المقرر والفصل: قبل الحصة في كل ترتيب، وفي الحصة على `wide` وحده (عنوان الموضوع مكانه على `compact`) */}
      <p className={`min-w-0 flex-1 items-baseline gap-1.5 wide:flex-none wide:gap-2.5 ${session ? "hidden wide:flex" : "flex"}`}>
        <span className="truncate text-xs text-ink-2 wide:text-[0.9375rem] wide:font-semibold wide:text-ink">{courseName}</span>
        <span className="shrink-0 text-xs text-ink-2 wide:text-sm">· {t("chapter", { number: number(chapterNo) })}</span>
      </p>
      {/* قبل الحصة: «يجهّز الشرح…» منطقة حيّة دائمة */}
      {session ? null : (
        <p role="status" className="contents">
          {phase === "idle" ? null : (
            <span className={`${CHIP} wide:bg-transparent wide:px-0 wide:text-sm`}>
              <span aria-hidden="true" className="relative flex h-2 w-2 shrink-0 items-center justify-center">
                {phase === "connecting" ? <span className="absolute h-2 w-2 rounded-pill bg-ink-2 motion-safe:animate-speak" /> : null}
                <span className="relative h-2 w-2 rounded-pill bg-ink-2" />
              </span>
              {t(`phase.${phase}`)}
            </span>
          )}
        </p>
      )}
      <span aria-hidden="true" className="hidden flex-1 wide:block" />

      {session ? (
        <>
          {session.chatPhase !== null && session.chatPhase !== "idle" ? (
            /* زينة على `compact`: الحالة تُعلَن في لوح المحادثة (`AskStatus`) وفي الشريط حين يعود */
            <p aria-hidden="true" className={`${CHIP} wide:hidden`}>
              <span className={`h-2 w-2 shrink-0 rounded-pill ${session.chatPhase === "live" ? "bg-live" : "bg-ink-2"}`} />
              {t(`phase.${session.chatPhase}`)}
            </p>
          ) : null}
          {minutes > 0 ? (
            <p
              className={`${CHIP} wide:h-auto wide:gap-2 wide:bg-transparent wide:px-0 wide:text-sm ${session.chatPhase !== null ? "hidden wide:inline-flex" : ""}`}
            >
              <ClockIcon className="h-4 w-4 shrink-0 wide:h-[18px] wide:w-[18px]" />
              <span className="wide:hidden">{t.rich("timeLeftChip", { count: minutes, countLabel: number(minutes), n })}</span>
              <span className="hidden wide:inline">{t.rich("timeLeftBar", { count: minutes, countLabel: number(minutes), n })}</span>
            </p>
          ) : null}
          {minutes > 0 ? <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-line wide:block" /> : null}
          <p className="hidden shrink-0 items-center gap-2 text-sm text-ink-2 wide:inline-flex">
            <GlobeIcon className="h-[18px] w-[18px]" />
            {t(`explainedIn.${session.language}`)}
          </p>
        </>
      ) : null}

      {/* الدعم رابط لا قرصٌ طافٍ (النمط ١٠: تحكّم الجلسة في الثلث السفلي)، ويُفتح في تبويب جديد فتستمر الحصة. في الحصة على
          `compact` في ورقة الفهرس لا هنا */}
      <span className={`relative shrink-0 ${session ? "hidden wide:flex" : "flex"}`}>
        <a
          href={whatsappHref(t("supportContext", { course: courseName, number: number(chapterNo) }))}
          target="_blank"
          rel="noopener noreferrer"
          title={t("supportLabel")}
          className="flex h-11 w-11 items-center justify-center rounded-pill text-ink-2 transition-colors hover:bg-panel wide:w-auto wide:gap-2 wide:border wide:border-line wide:px-4 wide:text-sm wide:font-medium wide:text-ink"
        >
          <WhatsappIcon className="h-[18px] w-[18px]" />
          {/* الاسم الكامل لقارئ الشاشة على `compact`، و«مساعدة» ظاهرة على `wide` (الاسم يطابق ما يُرى) */}
          <span className="sr-only wide:hidden">{t("supportLabel")}</span>
          <span className="hidden wide:inline">{t("help")}</span>
        </a>
        {supportHint ? <SupportHint /> : null}
      </span>
    </header>
  );
}
