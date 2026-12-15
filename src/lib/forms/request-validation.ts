import { z } from "zod";
import { isValidEmail, isValidSaudiMobile } from "./contact-validation";

/* Rules for the "Request a course" form: shared by the client and the route so they do not drift apart.
   The value "other" in the university field means a name typed by hand. */

export const OTHER_UNIVERSITY = "other";

/** An email when the student chooses email, otherwise a Saudi mobile number. */
export function isValidRequestContact(value: string, byEmail: boolean): boolean {
  return byEmail ? isValidEmail(value) : isValidSaudiMobile(value);
}

/** The university sent: the institution ID, or the typed name when "Other" is chosen. */
export function universityValue(university: string, universityOther: string): string {
  return university === OTHER_UNIVERSITY ? universityOther.trim() : university.trim();
}

export const requestBodySchema = z
  .object({
    university: z.string().trim().min(1),
    universityOther: z.string(),
    course: z.string().trim().min(1),
    contact: z.string(),
    byEmail: z.boolean(),
    locale: z.enum(["ar", "en"]),
  })
  .superRefine((value, ctx) => {
    if (value.university === OTHER_UNIVERSITY && !value.universityOther.trim()) {
      ctx.addIssue({ code: "custom", path: ["universityOther"] });
    }
    if (!isValidRequestContact(value.contact, value.byEmail)) {
      ctx.addIssue({ code: "custom", path: ["contact"] });
    }
  });
