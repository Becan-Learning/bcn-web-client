import { SegmentMessages } from "@/i18n/segment-messages";

/* رسائل هذا المقطع للمتصفّح: `i18n/segments.ts`. */
export default async function RequestLayout({ children, params }: LayoutProps<"/[locale]/request">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/request" locale={locale}>{children}</SegmentMessages>;
}
