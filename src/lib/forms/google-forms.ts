import "server-only";

/* Sends the site's forms to Google Forms from the server alone.
   The route posts to the public `formResponse` endpoint; the client never talks to Google.
   The form IDs are not secrets, but they stay here, outside the client bundle. */

export const SUBMIT_TIMEOUT_MS = 8_000;

export type GoogleFormConfig<Field extends string> = {
  /** A name that appears in the logs only. */
  name: string;
  /** The form's `…/formResponse` URL. */
  url: string;
  /** The input field in code to the input ID in Google (`entry.NNN`). */
  entries: Record<Field, string>;
};

/** Sends the values; `true` only on a 2xx response. Logs no value from the student. */
export async function submitToGoogleForm<Field extends string>(
  form: GoogleFormConfig<Field>,
  values: Record<Field, string>,
): Promise<boolean> {
  const body = new URLSearchParams();
  for (const field of Object.keys(form.entries) as Field[]) {
    body.set(form.entries[field], values[field]);
  }

  try {
    const res = await fetch(form.url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS),
    });
    if (res.ok) return true;
    console.error("[forms] Google rejected the submission", {
      form: form.name,
      status: res.status,
    });
    return false;
  } catch (error) {
    console.error("[forms] Google submission failed", {
      form: form.name,
      reason: error instanceof Error ? error.name : "unknown",
    });
    return false;
  }
}
