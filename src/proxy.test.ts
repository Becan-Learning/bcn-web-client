import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";

/* next-intl's own middleware is replaced by what it does that matters here: it forwards the request's headers (`NextResponse.next({ request: { headers } })`), which is how the nonce reaches Next. Its real behaviour
   is covered by the built server (see the PR). */
vi.mock("next-intl/middleware", () => ({ default: () => (request: NextRequest) => NextResponse.next({ request: { headers: request.headers } }) }));
import proxy from "./proxy";

const call = (path: string, cookie?: string) => proxy(new NextRequest(`http://localhost:3001${path}`, { headers: cookie ? { cookie } : {} }));
const csp = (response: Response) => response.headers.get("content-security-policy");

describe("the payment pages' Content Security Policy", () => {
  it.each(["/checkout?plan=lite", "/checkout/result?payment=x", "/en/checkout?plan=lite", "/en/checkout/result?payment=x"])("is sent on %s", (path) => {
    const policy = csp(call(path))!;
    expect(policy).toContain("connect-src 'self' https://api.moyasar.com");
    expect(policy).toMatch(/script-src 'self' 'nonce-[\w+/=]+'/);
  });

  it("is forwarded on the request too, which is where Next reads the nonce for its own scripts", () => {
    const response = call("/checkout?plan=lite");
    const nonce = csp(response)!.match(/'nonce-([^']+)'/)![1];
    const forwarded = response.headers.get("x-middleware-request-content-security-policy");
    expect(forwarded).toContain(`'nonce-${nonce}'`);
  });

  it("carries a new nonce on every request", () => {
    const nonces = [call("/checkout"), call("/checkout")].map((response) => csp(response)!.match(/'nonce-([^']+)'/)![1]);
    expect(nonces[0]).not.toBe(nonces[1]);
  });

  it.each(["/", "/plans", "/en/plans", "/c/cs101", "/checkouts", "/faq"])("is not sent on %s", (path) => {
    expect(csp(call(path))).toBeNull();
  });

  it("still sends a guest on /home to sign-in, without the policy", () => {
    const response = call("/home");
    expect(response.status).toBe(307);
    expect(csp(response)).toBeNull();
  });
});
