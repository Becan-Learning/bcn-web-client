import "server-only";
import type { GoogleFormConfig } from "./google-forms";

/* The "Request a course" form in Google Forms.
   **Changing the form in Google means updating these IDs here.** All fields are required
   in the form, and the contact-kind and interface-language fields are multiple choice: their values are literally
   as in `CONTACT_KIND` and `INTERFACE_LANGUAGE` or Google rejects them
   (note the capital letter in "Phone"). */

export type RequestField =
  | "university"
  | "course"
  | "contact"
  | "contactKind"
  | "language";

export const REQUEST_FORM: GoogleFormConfig<RequestField> = {
  name: "request",
  url: "https://docs.google.com/forms/d/e/1FAIpQLSeMGSFAoW63TmvUilYfsX7V6jF5D8SLUOEXor-QdqVwOEBYoQ/formResponse",
  entries: {
    university: "entry.132584660",
    course: "entry.2026721195",
    contact: "entry.739430397",
    contactKind: "entry.1510059797",
    language: "entry.1256442018",
  },
};

/** Contact channel to form option (`byEmail` means email). */
export const CONTACT_KIND = { email: "email", phone: "Phone" } as const;
