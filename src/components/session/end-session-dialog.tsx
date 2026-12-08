"use client";

import { useLocale, useTranslations } from "next-intl";
import { AlertDialog } from "radix-ui";
import { directionOf } from "@/i18n/direction";

/* «أنهِ الحصة؟» (W7): المدرّس سمع أو قرأ طلب الإنهاء (`end_session` من الباب الأمامي) والنواة لا تنهي نفسها، فنسأل الطالب
   على الشاشة قبل أي شيء. نعم: المسار نفسه لخروج الطالب بزرّه (آخر نبضة ثم `end` بسبب `student`) وتغلق غرفة المدرّس؛ لا (أو Escape):
   لا شيء، والحصة تمضي كما كانت (لا نوقف الصوت ولا نغيّر الشاشة وراءه).

   `AlertDialog` من Radix للآليات وحدها (حبس التركيز · Escape · البوابة · التركيز على «كمّل» أولًا، فالضغط العارض لا ينهي الحصة).
   على الجوال لوح من الأسفل (الثلث السفلي، النمط ١٠) وعلى الأعرض صندوق وسط الشاشة. داخل البوابة فيعيد سطح الجلسة الداكن بنفسه. */

const PRIMARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill bg-pressable px-6 font-semibold text-on-pressable";
const SECONDARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill border border-line bg-surface px-6 font-semibold text-ink hover:bg-surface-2";

export function EndSessionDialog({
  open,
  onCancel,
  onCloseAutoFocus,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  /** من يستعيد التركيز عند الإغلاق (لا زرّ يفتح النافذة، فالقرار لمن فتحها) */
  onCloseAutoFocus: (event: Event) => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("Session.endSession");
  const locale = useLocale();
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => (next ? undefined : onCancel())}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay data-theme="dark" data-surface="session" className="bcn-menu-overlay fixed inset-0 z-40 bg-ground/80" />
        <AlertDialog.Content
          dir={directionOf(locale)}
          data-theme="dark"
          data-surface="session"
          onCloseAutoFocus={onCloseAutoFocus}
          className="fixed inset-x-0 bottom-0 z-50 flex flex-col gap-4 rounded-t-xl border-t border-line bg-surface-3 p-5 text-ink shadow-lift md:inset-0 md:m-auto md:h-fit md:w-[26rem] md:rounded-xl md:border"
        >
          <AlertDialog.Title className="text-xl font-bold text-ink">{t("title")}</AlertDialog.Title>
          <AlertDialog.Description className="leading-base text-ink-2">{t("hint")}</AlertDialog.Description>
          <div className="flex flex-wrap items-center gap-3">
            <AlertDialog.Action asChild>
              <button type="button" onClick={onConfirm} className={PRIMARY}>{t("confirm")}</button>
            </AlertDialog.Action>
            <AlertDialog.Cancel asChild>
              <button type="button" className={SECONDARY}>{t("cancel")}</button>
            </AlertDialog.Cancel>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
