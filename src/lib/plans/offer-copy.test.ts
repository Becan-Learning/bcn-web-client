import { describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { FAQ } from "@/lib/data/faq";

/* The finals offer is one payment by bank transfer, arranged with customer service on WhatsApp, valid until the end of finals (ADR 0021).
   Nothing on the site may promise a payment method, a gateway or a renewal that does not exist.
   Two namespaces are exempt until their own tickets land: `Checkout` (web ticket 130 replaces the mock payment page and deletes its messages)
   and `Settings` (ticket 131 removes the subscription page's renewal and cancel copy). */
const PENDING = new Set(["Checkout", "Settings"]);

const BANNED: [string, RegExp][] = [
  ["mada", /\bmada\b|(^|\s)مدى(\s|$|[،.:])/i],
  ["Apple Pay", /apple\s*pay/i],
  ["card", /\bcards?\b|بطاق/i],
  ["gateway", /gateway|بوابة/i],
  ["renewal", /renew|تجديد|تتجدد|يتجدد/i],
  ["cancel anytime", /cancel\s*(any\s*time|renewal)|تلغي في أي وقت|ألغِ التجديد/i],
  ["a billing cycle", /every 30 days.*(pay|charge)|per month|monthly|شهري/i],
];

function strings(value: unknown, path: string[], out: [string, string][]) {
  if (typeof value === "string") out.push([path.join("."), value]);
  else if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) strings(child, [...path, key], out);
}

function offenders(entries: [string, string][]) {
  return entries.flatMap(([path, text]) => BANNED.filter(([, pattern]) => pattern.test(text)).map(([name]) => `${path}: ${name}`));
}

describe.each([["ar", ar], ["en", en]] as const)("%s copy", (locale, messages) => {
  it("promises no payment method, gateway, renewal or cancel-anytime outside the namespaces waiting for their tickets", () => {
    const entries: [string, string][] = [];
    for (const [namespace, value] of Object.entries(messages)) if (!PENDING.has(namespace)) strings(value, [namespace], entries);
    expect(offenders(entries)).toEqual([]);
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
