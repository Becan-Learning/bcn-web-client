import { describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { FAQ } from "@/lib/data/faq";

/* The finals offer is one payment on the payment page by card (mada, Visa, Mastercard), valid until the end of finals (ADR 0021, ADR 0022).
   Nothing on the site may describe bank transfer or activation through WhatsApp, which are gone, or promise a renewal, a cancel-anytime or a tax invoice,
   which do not exist; every namespace is searched. Card, mada and Apple Pay are allowed words: the site may name a method it really offers. */

const BANNED: [string, RegExp][] = [
  ["bank transfer", /bank\s*(transfer|account|details)|wire\s*transfer|\biban\b|transfer\s*receipt|بنكي|بنكية|إيصال\s*التحويل/i],
  ["activation on WhatsApp", /whatsapp.*(activat|receipt|transfer)|(activat|receipt|transfer).*whatsapp|واتس\s*اب.*(تفعيل|يفعّل|فعّل|إيصال)|(تفعيل|يفعّل|فعّل|إيصال).*واتس\s*اب/i],
  ["tax invoice", /invoice|فاتور|فواتير/i],
  ["renewal", /renew|تجديد|تتجدد|يتجدد/i],
  ["cancel anytime", /cancel\s*(any\s*time|renewal)|تلغي في أي وقت|ألغِ التجديد/i],
  ["a billing cycle", /every 30 days.*(pay|charge)|per month|monthly|اشتراك شهري|سعر شهري|رسوم شهرية|دفعة شهرية|كل شهر|في الشهر/i],
];

function strings(value: unknown, path: string[], out: [string, string][]) {
  if (typeof value === "string") out.push([path.join("."), value]);
  else if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) strings(child, [...path, key], out);
}

function offenders(entries: [string, string][]) {
  return entries.flatMap(([path, text]) => BANNED.filter(([, pattern]) => pattern.test(text)).map(([name]) => `${path}: ${name}`));
}

describe.each([["ar", ar], ["en", en]] as const)("%s copy", (locale, messages) => {
  it("describes no bank transfer, WhatsApp activation, tax invoice, renewal or cancel-anytime in any namespace", () => {
    const entries: [string, string][] = [];
    /* `Checkout` is the bank-transfer payment page's own text; the card payment page replaces it (bcn-web-client#155, merged together with this change). Drop this exclusion there. */
    for (const [namespace, value] of Object.entries(messages)) if (namespace !== "Checkout") strings(value, [namespace], entries);
    expect(offenders(entries)).toEqual([]);
  });

  it("names the card methods that are really offered where the site says how to pay", () => {
    const record = messages as unknown as { Plans: { howToPay: string }; Landing: { Sections: { pricingNote: string } } };
    const methods = locale === "ar" ? ["مدى", "فيزا", "ماستركارد"] : ["mada", "Visa", "Mastercard"];
    for (const text of [record.Plans.howToPay, record.Landing.Sections.pricingNote]) for (const method of methods) expect(text).toContain(method);
  });

  it("states the card-data and Coupon-email lines of the Privacy policy", () => {
    const what = (messages as unknown as { Legal: { Privacy: { sections: { what: { points1: { item3: string; item5: string } } } } } }).Legal.Privacy.sections.what.points1;
    expect(what.item3).toContain(locale === "ar" ? "ولا تحفظها بيكان أبدًا" : "never stored by Becan");
    expect(what.item5).toContain(locale === "ar" ? "إلى أن يزيلها الفريق" : "until staff remove them");
  });

  it("promises none in the FAQ data", () => {
    const entries: [string, string][] = FAQ.flatMap((group) =>
      group.questions.flatMap((item, index): [string, string][] => [
        [`${group.id}.${index}.q`, item.q[locale]],
        ...item.a.map((line, lineIndex): [string, string] => [`${group.id}.${index}.a${lineIndex}`, line[locale]]),
      ]),
    );
    expect(offenders(entries)).toEqual([]);
  });

  it("has no PlanFacts, refunds, invoices or minutes-table messages left", () => {
    const record = messages as unknown as Record<string, Record<string, unknown>>;
    expect(record.PlanFacts).toBeUndefined();
    expect(record.Legal.Refunds).toBeUndefined();
    expect(record.Settings.Invoices).toBeUndefined();
    expect(record.SiteFooter.refunds).toBeUndefined();
    for (const key of ["minutes", "hours", "sessions", "courses", "comparison", "comparisonCaption", "sharedFeatures"]) expect(record.Plans[key]).toBeUndefined();
  });
});

describe("Terms fair-use section", () => {
  it("states the paid caps and what happens at the limit, in both languages", () => {
    const arText = JSON.stringify(ar.Legal.Terms.sections.fairUse);
    const enText = JSON.stringify(en.Legal.Terms.sections.fairUse);
    for (const text of [arText, enText]) {
      expect(text).toContain("100");
      expect(text).toContain("150");
    }
    expect(ar.Legal.Terms.sections.fairUse.paragraph3).toContain("المحتوى الأساسي");
    expect(en.Legal.Terms.sections.fairUse.paragraph3).toContain("base content stays fully available");
  });
});
