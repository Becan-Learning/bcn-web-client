import { getSessionCookie } from "better-auth/cookies";

/* Does the request carry a Better Auth session cookie? A quick check that does not verify its validity.

   The same check as `src/proxy.ts` (`getSessionCookie` with the default prefix): the server does not set `cookiePrefix`,
   so the name is `better-auth.session_token`, and in secured production `__Secure-better-auth.session_token`,
   and the library accepts both forms and accepts the hyphen `-` in place of the dot. A visitor with no cookie does not merit a trip to the server. */
export function hasSessionCookie(cookie: string | null | undefined): cookie is string {
  return !!cookie && getSessionCookie(new Headers({ cookie })) !== null;
}
