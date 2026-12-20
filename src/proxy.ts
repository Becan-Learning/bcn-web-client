import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { routing } from "./i18n/routing";
import { checkoutPolicy, isCheckoutPath } from "./lib/checkout/checkout-policy";

const handleI18nRouting = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const prefix = routing.locales.find(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`),
  );
  const prefixed = prefix !== undefined;
  const path = prefix ? pathname.slice(prefix.length + 1) || "/" : pathname;
  const locale = prefix ?? (request.cookies.get("NEXT_LOCALE")?.value === "en" ? "en" : "ar");
  const gated = path === "/home" || ["/session", "/settings"].some(
    (route) => path === route || path.startsWith(`${route}/`),
  );

  /* The cookie's presence is only a quick check; the pages verify the session on the server. */
  if (gated && !getSessionCookie(request)) {
    const url = request.nextUrl.clone();
    url.pathname = locale === "en" ? "/en/sign-in" : "/sign-in";
    url.search = "";
    url.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  /* Opening an English link does not record a choice; we read only the switcher's choice. */
  if (!prefixed && request.cookies.get("NEXT_LOCALE")?.value === "en") {
    const url = request.nextUrl.clone();
    url.pathname = `/en${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(url);
  }

  /* The payment pages carry their own Content Security Policy (`lib/checkout/checkout-policy.ts`). Next reads the nonce from the policy in the *request* headers and puts it on its inline scripts,
     so the policy goes on the request that next-intl forwards as well as on the response. */
  if (isCheckoutPath(path)) {
    const policy = checkoutPolicy({ nonce: btoa(crypto.randomUUID()), dev: process.env.NODE_ENV === "development" });
    const headers = new Headers(request.headers);
    headers.set("content-security-policy", policy);
    const response = handleI18nRouting(new NextRequest(request, { headers }));
    response.headers.set("Content-Security-Policy", policy);
    return response;
  }

  return handleI18nRouting(request);
}

export const config = {
  matcher: "/((?!api(?:/|$)|cdn(?:/|$)|_next(?:/|$)|_vercel(?:/|$)|.*\\..*).*)",
};
