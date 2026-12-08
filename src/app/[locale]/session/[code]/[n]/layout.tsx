import { SegmentMessages } from "@/i18n/segment-messages";

/* رسائل هذا المقطع للمتصفّح: `i18n/segments.ts`. */
export default async function SessionLayout({ children, params }: LayoutProps<"/[locale]/session/[code]/[n]">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/session/[code]/[n]" locale={locale}>{children}</SegmentMessages>;
}
