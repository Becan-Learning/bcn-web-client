import type { Localized } from "@/i18n/localized";

/* Support data: a single source for the contact page, the floating WhatsApp button,
   the support button in the session bar and the payment result page. */

export const WHATSAPP = "966501473370";
export const WHATSAPP_SHOWN = "+966 50 147 3370";

/** The chat link, with a first message that spares support the question "where are you writing from?" */
export const whatsappHref = (context?: string) =>
  `https://wa.me/${WHATSAPP}` +
  (context ? `?text=${encodeURIComponent(context)}` : "");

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
