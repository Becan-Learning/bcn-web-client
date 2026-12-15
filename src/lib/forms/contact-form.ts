import "server-only";
import type { GoogleFormConfig } from "./google-forms";

/* The "Contact us" form in Google Forms.
   **Changing the form in Google means updating these IDs here.** All fields are required
   in the form, and the language field is a multiple choice: its value is literally "Arabic" or "English"
   or Google rejects it. */

export type ContactField = "topic" | "contact" | "message" | "language";

export const CONTACT_FORM: GoogleFormConfig<ContactField> = {
  name: "contact",
  url: "https://docs.google.com/forms/d/e/1FAIpQLSfhXJdbMIef3r6LzlzSXe9ZuE__nLCA4_5fA-Amk6zVHv5_3Q/formResponse",
  entries: {
    topic: "entry.941142573",
    contact: "entry.2035918014",
    message: "entry.1876293115",
    language: "entry.1748937113",
  },
};

/** Interface language to form option. */
export const INTERFACE_LANGUAGE = { ar: "Arabic", en: "English" } as const;
