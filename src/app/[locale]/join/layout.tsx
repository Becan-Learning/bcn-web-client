import { SegmentMessages } from "@/i18n/segment-messages";

/* This segment's messages for the browser: `i18n/segments.ts`. */
export default async function JoinLayout({ children, params }: LayoutProps<"/[locale]/join">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/join" locale={locale}>{children}</SegmentMessages>;
}
