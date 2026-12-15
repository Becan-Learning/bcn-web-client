import type { Localized } from "@/i18n/localized";

/* The payment methods the settings subscription page's paid-plan panel names (`paid-plan-panel.tsx`), and nothing more. The payment page
   no longer uses them (it is a bank transfer): this file goes with that panel in web ticket 131.

   There is no subscription and no invoices here: what the student sees of their plan comes from the server
   (`/me/allowance` and `/plans`), and until a payment gateway exists nothing is charged and
   there are no invoices. The price is not written in this file.

   mada first: many students have no credit card, and its absence cuts off a large
   share of the market. The order in the array is the display order. */

export type MethodId = "mada" | "applepay" | "card";

export type Method = {
  id: MethodId;
  label: Localized;
  /** Written after the name: what the student needs to decide, not marketing copy */
  note: Localized;
  /** The Latin name is wrapped in dir="ltr" in the UI */
  latin?: Localized;
};

export const METHODS: Method[] = [
  { id: "mada", label: { ar: "مدى", en: "mada" }, note: { ar: "بطاقة بنكك المحلية", en: "Your local bank card" } },
  {
    id: "applepay",
    label: { ar: "Apple Pay", en: "Apple Pay" },
    latin: { ar: "Apple Pay", en: "Apple Pay" },
    note: { ar: "من جوالك بلا كتابة أرقام", en: "Pay from your phone without entering numbers" },
  },
  { id: "card", label: { ar: "بطاقة ائتمانية", en: "Credit card" }, note: { ar: "فيزا أو ماستركارد", en: "Visa or Mastercard" } },
];
