import type { createFormatter } from "next-intl";

export function formatRenewalDate(format: Pick<ReturnType<typeof createFormatter>, "dateTime">, date: Date): string {
  return format.dateTime(date, {
    day: "numeric",
    month: "long",
    year: "numeric",
    calendar: "gregory",
    numberingSystem: "latn",
    /* A usage cycle is a point in time; it is shown in Riyadh time so the day does not shift. */
    timeZone: "Asia/Riyadh",
  });
}
