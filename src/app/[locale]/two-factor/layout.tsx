import { SegmentMessages } from "@/i18n/segment-messages";

/* رسائل هذا المقطع للمتصفّح: `i18n/segments.ts`. */
export default async function TwoFactorLayout({ children, params }: LayoutProps<"/[locale]/two-factor">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/two-factor" locale={locale}>{children}</SegmentMessages>;
}
