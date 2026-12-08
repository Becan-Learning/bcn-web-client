"use client";

import { NextIntlClientProvider, useLocale } from "next-intl";
import type { Messages } from "./segments";

/* مزوّد رسائل متداخل: يستبدل رسائل المزوّد الجذري بقائمة المقطع (`segments.ts`). مكوّن عميل عمدًا: النسخة الخادمية
   من `NextIntlClientProvider` تقرأ إعداد الطلب (ترويسات) كل ما لم يُمرَّر لها فتجعل الصفحة الثابتة ديناميكية.
   أمّا النسخة العميلة فلا تقرأ شيئًا: `IntlProvider` يرث `timeZone` و`now` و`formats` (و`onError`) من المزوّد
   الجذري حين لا تُمرَّر (`use-intl`: `prevContext?.…`)، واللغة من `useLocale()`. */
export function MessagesScope({ messages, children }: { messages: Partial<Messages>; children: React.ReactNode }) {
  const locale = useLocale();
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
