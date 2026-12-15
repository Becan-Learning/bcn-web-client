import { SegmentMessages } from "@/i18n/segment-messages";

/* This segment's messages for the browser: `i18n/segments.ts`. */
export default async function CheckoutLayout({ children, params }: LayoutProps<"/[locale]/checkout">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/checkout" locale={locale}>{children}</SegmentMessages>;
}
