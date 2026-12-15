import { SegmentMessages } from "@/i18n/segment-messages";

/* This segment's messages for the browser: `i18n/segments.ts`. */
export default async function SessionLayout({ children, params }: LayoutProps<"/[locale]/session/[code]/[n]">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/session/[code]/[n]" locale={locale}>{children}</SegmentMessages>;
}
