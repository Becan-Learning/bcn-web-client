/* Sends the "Request a course" form from the browser to the web's own route, not to Google. */

export type RequestPayload = {
  /** The institution ID, or `other` with `universityOther`. */
  university: string;
  universityOther: string;
  course: string;
  contact: string;
  byEmail: boolean;
  locale: "ar" | "en";
  /** Bot trap: stays empty for people. */
  website: string;
  /** The moment the form was shown (ms). */
  startedAt: number;
};

export type RequestResult = "sent" | "rate-limited" | "failed";

export async function sendRequest(payload: RequestPayload): Promise<RequestResult> {
  try {
    const res = await fetch("/api/forms/request", {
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
