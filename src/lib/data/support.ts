import type { Localized } from "@/i18n/localized";

/* Support data: a single source for the contact page, the floating WhatsApp button
   and the support button in the session bar. */

export const WHATSAPP = "966501473370";
export const WHATSAPP_SHOWN = "+966 50 147 3370";

/** The chat link, with a first message that spares support the question "where are you writing from?" */
export const whatsappHref = (context?: string) =>
  `https://wa.me/${WHATSAPP}` +
  (context ? `?text=${encodeURIComponent(context)}` : "");

/* Becan's bank account, which students transfer to. The payment page (`/checkout`) renders its four bank rows from this object and from nothing else.
   The IBAN is stored as the bank prints it, with no spaces (`SA` + 22 digits, 24 characters): the page shows it grouped in fours and copies this exact string.
   `support.test.ts` checks the IBAN's check digits and that it holds the account number, so a mistyped digit fails the tests. */
export const BANK_DETAILS: {
  bankName: Localized;
  accountHolder: Localized;
  iban: string;
  accountNumber: string;
} = {
  bankName: { ar: "البنك الاهلي السعودي", en: "SNB" },
  accountHolder: { ar: "شركة التقنية والذكاء الاصطناعي في التعليم والتدريب", en: "شركة التقنية والذكاء الاصطناعي في التعليم والتدريب" },
  iban: "SA5310000059200000217603",
  accountNumber: "59200000217603",
};

/** An IBAN in groups of four for reading (`SA03 8000 …`); the copy button still copies the ungrouped string. */
export const groupIban = (iban: string) => iban.replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 ");

/* Reply times: explicit, with no "24/7" promise: a promise we do not keep costs
   more trust than it earns. */
export const HOURS: {
  id: string;
  channel: Localized;
  when: Localized;
  reply: Localized;
}[] = [
  {
    id: "whatsapp",
    channel: { ar: "واتساب", en: "WhatsApp" },
    when: {
      ar: "كل يوم 10 صباحًا – 10 مساءً",
      en: "Every day, 10 AM – 10 PM",
    },
    reply: { ar: "خلال ساعتين", en: "Within two hours" },
  },
  {
    id: "email",
    channel: { ar: "البريد والنموذج", en: "Email and contact form" },
    when: { ar: "أيام العمل", en: "Business days" },
    reply: { ar: "خلال يوم عمل واحد", en: "Within one business day" },
  },
];
