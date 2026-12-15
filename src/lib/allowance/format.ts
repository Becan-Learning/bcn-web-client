import type { createFormatter } from "next-intl";
import type { Allowance } from "./schema";

/** The moment the student's Plan stops holding: the end of its Term end day (Riyadh) for a paid Plan, the end of the Period for Free */
export function planEndsAt({ plan, period }: Pick<Allowance, "plan" | "period">): Date {
  /* Noon in Riyadh (UTC+3) on the Term end day: any time that day formats as the same date in `Asia/Riyadh` */
  return plan.termEndsOn ? new Date(`${plan.termEndsOn}T12:00:00+03:00`) : new Date(period.end);
}

export function formatRenewalDate(format: Pick<ReturnType<typeof createFormatter>, "dateTime">, date: Date): string {
  return format.dateTime(date, {
    day: "numeric",
    month: "long",
    year: "numeric",
    calendar: "gregory",
    numberingSystem: "latn",
    /* A Plan's end is a point in time; it is shown in Riyadh time so the day does not shift. */
    timeZone: "Asia/Riyadh",
  });
}
