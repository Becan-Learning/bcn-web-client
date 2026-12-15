import { SegmentMessages } from "@/i18n/segment-messages";

/* This segment's messages for the browser: `i18n/segments.ts`. */
export default async function ResetPasswordLayout({ children, params }: LayoutProps<"/[locale]/reset-password">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/reset-password" locale={locale}>{children}</SegmentMessages>;
}
