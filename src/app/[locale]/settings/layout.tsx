import { SegmentMessages } from "@/i18n/segment-messages";

/* This segment's messages for the browser: `i18n/segments.ts`. */
export default async function SettingsLayout({ children, params }: LayoutProps<"/[locale]/settings">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/settings" locale={locale}>{children}</SegmentMessages>;
}
