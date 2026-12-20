import { SegmentMessages } from "@/i18n/segment-messages";
import { CheckoutDocument } from "./checkout-document";

/* This segment's messages for the browser: `i18n/segments.ts`. Every page under it is a payment page: see `checkout-document.tsx`. */
export default async function CheckoutLayout({ children, params }: LayoutProps<"/[locale]/checkout">) {
  const { locale } = await params;
  return (
    <SegmentMessages scope="[locale]/checkout" locale={locale}>
      <CheckoutDocument>{children}</CheckoutDocument>
    </SegmentMessages>
  );
}
