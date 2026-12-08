import { SegmentMessages } from "@/i18n/segment-messages";

/* رسائل هذا المقطع للمتصفّح: `i18n/segments.ts`. */
export default async function FaqLayout({ children, params }: LayoutProps<"/[locale]/faq">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/faq" locale={locale}>{children}</SegmentMessages>;
}
