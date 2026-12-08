import { SegmentMessages } from "@/i18n/segment-messages";

/* رسائل هذا المقطع للمتصفّح: `i18n/segments.ts`. */
export default async function ContactLayout({ children, params }: LayoutProps<"/[locale]/contact">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/contact" locale={locale}>{children}</SegmentMessages>;
}
