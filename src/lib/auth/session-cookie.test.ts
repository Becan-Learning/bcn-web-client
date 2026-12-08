import { describe, expect, it } from "vitest";
import { getSessionCookie } from "better-auth/cookies";
import { hasSessionCookie } from "./session-cookie";

describe("hasSessionCookie", () => {
  it.each([
    ["the plain name", "better-auth.session_token=abc"],
    ["the __Secure- name used on HTTPS", "__Secure-better-auth.session_token=abc"],
    ["among other cookies", "NEXT_LOCALE=en; better-auth.session_token=abc; theme=dark"],
    ["the hyphen spelling the library also accepts", "better-auth-session_token=abc"],
  ])("accepts %s", (_, cookie) => expect(hasSessionCookie(cookie)).toBe(true));

  it.each([
    ["no cookie header", null],
    ["an empty header", ""],
    ["an unrelated cookie", "NEXT_LOCALE=en"],
    ["the session cache cookie, which is not the session", "better-auth.session_data=abc"],
    ["an empty token", "better-auth.session_token="],
    ["another prefix", "other.session_token=abc"],
  ])("rejects %s", (_, cookie) => expect(hasSessionCookie(cookie)).toBe(false));

  it("agrees with what src/proxy.ts decides on the same request", () => {
    for (const cookie of ["better-auth.session_token=abc", "__Secure-better-auth.session_token=abc", "NEXT_LOCALE=en"]) {
      expect(hasSessionCookie(cookie)).toBe(getSessionCookie(new Headers({ cookie })) !== null);
    }
  });
});
