import { SegmentMessages } from "@/i18n/segment-messages";

/* رسائل هذا المقطع للمتصفّح: `i18n/segments.ts`. */
export default async function ForgotPasswordLayout({ children, params }: LayoutProps<"/[locale]/forgot-password">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/forgot-password" locale={locale}>{children}</SegmentMessages>;
}
