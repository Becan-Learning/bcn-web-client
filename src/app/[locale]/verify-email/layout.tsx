import { SegmentMessages } from "@/i18n/segment-messages";

/* This segment's messages for the browser: `i18n/segments.ts`. */
export default async function VerifyEmailLayout({ children, params }: LayoutProps<"/[locale]/verify-email">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/verify-email" locale={locale}>{children}</SegmentMessages>;
}
