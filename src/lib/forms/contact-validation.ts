/* Contact form rules: shared by the client and the route so they do not drift apart. */

export const CONTACT_TOPICS = ["course", "session", "account", "other"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export const MESSAGE_MIN_LENGTH = 10;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAUDI_MOBILE = /^0\d{9}$/;

export function isValidEmail(value: string): boolean {
  return EMAIL.test(value.trim());
}

/** A Saudi mobile number in the form 05xxxxxxxx (spaces and dashes are removed). */
export function isValidSaudiMobile(value: string): boolean {
  return SAUDI_MOBILE.test(value.trim().replace(/[\s-]/g, ""));
}

/** An email or a Saudi mobile number. */
export function isValidContact(value: string): boolean {
  return isValidEmail(value) || isValidSaudiMobile(value);
}

export function isValidMessage(value: string): boolean {
  return value.trim().length >= MESSAGE_MIN_LENGTH;
}
