"use client";

import { useFormatter, useTranslations } from "next-intl";
import { CloseIcon, LeaveIcon, Waveform, WhatsappIcon } from "@/components/becan/icons";
import { whatsappHref } from "@/lib/data/support";

/* الشريط العلوي لشاشة الجلسة — رفيع، معلوماتي، ولا يتفاعل عدا الدعم والخروج. زرّ الخروج نوعان: × يعود إلى المقرر فورًا
   (قبل أن تُفتح حصة، أو بعد أن انتهت)، و«إنهاء الحصة» (`exit="end"`) الذي يمرّ بنافذة التأكيد في الحصة الجارية. */

/** ما يفعله زرّ الخروج: `leave` يترك الشاشة فورًا (×)، و`end` يطلب إنهاء حصة جارية (أيقونة الخروج) */
export type ExitKind = "leave" | "end";

/** ما يُقال في الشريط: `idle` بلا نصّ (انتظار زرّ)، و`live` الشرح الصوتي، و`paused` وقّفه الطالب،
    و`question` سؤال الفهم ينتظر إجابة، و`connecting` تجهيز، و`cut` تعذّر المتابعة. */
export type Phase = "idle" | "connecting" | "live" | "paused" | "question" | "cut";

/* فقاعة تشير إلى أيقونة الدعم — زخرفية (aria-hidden) تختفي بعد 3 ثوانٍ، والمدخل نفسه له اسم دائم
   لقارئ الشاشة. أسفل الأيقونة ونهايتها على نهاية الأيقونة كي لا تخرج من الشاشة، والسهم وحده
   يتوسّط الأيقونة. */
function SupportHint() {
  const t = useTranslations("Session");
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-full z-30 flex justify-center"
      >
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

/* ————— الشريط العلوي ————— */

export function TopBar({
  phase,
  courseName,
  chapterNo,
  detail,
  supportHint,
  exit = "leave",
  onExit,
}: {
  phase: Phase;
  courseName: string;
  chapterNo: number;
  /** «الموضوع 2 من 5» */
  detail?: string;
  /** فقاعة تشير إلى أيقونة الدعم — تظهر حين لا تكون بطاقة الدعم في لوحة الدروس ظاهرة */
  supportHint?: boolean;
  /** أيّ الزرّين يُرسم؛ `end` للحصة الجارية فقط */
  exit?: ExitKind;
  /** `opener` هو الزرّ نفسه: يعود إليه التركيز حين تُغلق نافذة التأكيد */
  onExit: (opener: HTMLElement) => void;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) =>
    format.number(value, { numberingSystem: "latn" });
  const live = phase === "live";
  /* النبضة للتجهيز وحده؛ أثناء الشرح الموجة، وفي السؤال والإيقاف يبقى النصّ بلا حركة (بريف الجلسة، الحالة 3) */
  const pulse = phase === "connecting";

  return (
    <header className="flex shrink-0 items-center justify-between gap-3 px-3 py-1 md:px-4">
      <p
        role="status"
        className={`flex items-center gap-2 text-xs font-semibold ${
          live ? "text-success" : "text-ink"
        }`}
      >
        {/* مؤشّر واحد لكل حالة: موجة أثناء الشرح، نبضة أثناء الاستماع */}
        {live ? <Waveform className="h-3 text-success" /> : null}
        {pulse ? (
          <span
            aria-hidden="true"
            className="relative inline-flex h-2 w-2 shrink-0 items-center justify-center"
          >
            <span className="absolute inline-block h-2 w-2 rounded-pill bg-ink animate-speak" />
            <span className="relative inline-block h-2 w-2 rounded-pill bg-ink" />
          </span>
        ) : null}
        {t(`phase.${phase}`)}
      </p>

      <p className="min-w-0 truncate text-xs text-ink-2">
        {t(detail ? "courseChapterDetail" : "courseChapter", {
          course: courseName,
          number: number(chapterNo),
          ...(detail ? { detail } : {}),
        })}
      </p>

      {/* هدف اللمس 44px على الجوال، وأصغر على الديسكتوب حيث الإدخال فأرة.
          الدعم رابط صغير لا قرصٌ طافٍ (النمط ١٠: تحكّم الجلسة في الثلث السفلي)،
          ويُفتح في تبويب جديد فتستمر الحصة. */}
      <div className="flex shrink-0 items-center">
        <span className="relative flex">
          <a
            href={whatsappHref(
              t("supportContext", {
                course: courseName,
                number: number(chapterNo),
              }),
            )}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("supportLabel")}
            title={t("supportLabel")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink-2 hover:bg-panel pointer-fine:md:h-8 pointer-fine:md:w-8"
          >
            <WhatsappIcon className="h-4 w-4" />
          </a>
          {supportHint ? <SupportHint /> : null}
        </span>
        <button
          type="button"
          data-tool="exit"
          onClick={(event) => onExit(event.currentTarget)}
          aria-label={exit === "end" ? t("end") : t("exit")}
          title={exit === "end" ? t("end") : t("exit")}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink-2 hover:bg-panel pointer-fine:md:h-8 pointer-fine:md:w-8"
        >
          {exit === "end" ? <LeaveIcon className="h-4 w-4" /> : <CloseIcon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
}

