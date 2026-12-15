import type { ContactTopic } from "./contact-validation";

/* Sends the contact form from the browser to the web's own route, not to Google. */

export type ContactPayload = {
  topic: ContactTopic;
  contact: string;
  message: string;
  locale: "ar" | "en";
  /** Bot trap: stays empty for people. */
  website: string;
  /** The moment the form was shown (ms). */
  startedAt: number;
};

export type ContactResult = "sent" | "rate-limited" | "failed";

export async function sendContact(payload: ContactPayload): Promise<ContactResult> {
  try {
    const res = await fetch("/api/forms/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) return "sent";
    return res.status === 429 ? "rate-limited" : "failed";
  } catch {
    return "failed";
  }
}
