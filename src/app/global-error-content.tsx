"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { Error as ar } from "../../messages/ar.json";
import { Error as en } from "../../messages/en.json";
import { PrimaryButton } from "@/components/becan/kit";

/* متن `global-error.tsx`: الرسالة (`Error` من `messages/` بلغتَيها) والمزوّد وزرّ المحاولة. في وحدة مستقلة
   لأن `global-error` يدخل حزمة كل صفحة، والرسائل بلغتَيها نحو 130KB خام: تُحمَّل هذه الوحدة عند العطل وحده. */

const messages = { ar: { Error: ar }, en: { Error: en } };
/* المزوّد يقرأ إعداد الطلب ما لم تُعطَ هذه صراحةً، وهنا لا طلب: لا تواريخ في الرسالة فقيمتها لا تُعرض. */
const NOW = new Date(0);
const FORMATS = {};

type Props = { locale: "ar" | "en"; error: Error & { digest?: string }; reset: () => void };

export default function GlobalErrorContent(props: Props) {
  return (
    <NextIntlClientProvider locale={props.locale} messages={messages[props.locale]} timeZone="UTC" now={NOW} formats={FORMATS}>
      <Content {...props} />
    </NextIntlClientProvider>
  );
}

function Content({ locale, error, reset }: Props) {
  const t = useTranslations("Error");
  const router = useRouter();
  /* كما في `[locale]/error.tsx`: `reset` وحده لا يعيد القراءة من الخادم. */
  const retry = () => startTransition(() => {
    router.refresh();
    reset();
  });
  const prefix = locale === "en" ? "/en" : "";
  const link = (href: string, chunks: React.ReactNode) => (
    <a href={`${prefix}${href}`} className="font-semibold text-pressable underline underline-offset-4">{chunks}</a>
  );
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col justify-center px-4 py-16 md:px-8 xl:px-10">
      <div className="max-w-measure">
        <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">{t("title")}</h1>
        <p className="mt-4 leading-base text-ink-2">{t("body")}</p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
          <PrimaryButton onClick={retry} className="w-full sm:w-fit">{t("retry")}</PrimaryButton>
        </div>

        <p className="mt-8 text-sm text-ink-2">
          {t.rich("help", { contact: (chunks) => link("/contact", chunks), status: (chunks) => link("/status", chunks) })}
        </p>
        {error.digest ? (
          <p className="mt-4 text-sm text-ink-2">
            {t.rich("digest", {
              digest: error.digest,
              code: (chunks) => <span dir="ltr" className="font-semibold text-ink">{chunks}</span>,
            })}
          </p>
        ) : null}
      </div>
    </main>
  );
}
