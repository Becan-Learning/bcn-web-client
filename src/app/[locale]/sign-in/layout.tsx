import { SegmentMessages } from "@/i18n/segment-messages";

/* This segment's messages for the browser: `i18n/segments.ts`. */
export default async function SignInLayout({ children, params }: LayoutProps<"/[locale]/sign-in">) {
  const { locale } = await params;
  return <SegmentMessages scope="[locale]/sign-in" locale={locale}>{children}</SegmentMessages>;
}
