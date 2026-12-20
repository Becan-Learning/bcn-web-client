import { describe, expect, it } from "vitest";
import { MOYASAR_API, checkoutPolicy, isCheckoutPath } from "./checkout-policy";

const directives = (policy: string) => Object.fromEntries(policy.split("; ").map((part) => { const [name, ...values] = part.split(" "); return [name, values]; }));

describe("isCheckoutPath", () => {
  it.each(["/checkout", "/checkout/result", "/en/checkout", "/en/checkout/result"])("is a payment page: %s", (path) => expect(isCheckoutPath(path)).toBe(true));
  it.each(["/", "/plans", "/checkoutx", "/en", "/en/plans", "/c/checkout", "/fr/checkout"])("is not: %s", (path) => expect(isCheckoutPath(path)).toBe(false));
});

describe("checkoutPolicy", () => {
  const policy = directives(checkoutPolicy({ nonce: "abc" }));

  it("lets scripts come from this origin, the nonce and Apple's script host (Apple Pay), and from no other host", () => {
    expect(policy["script-src"]).toEqual(["'self'", "'nonce-abc'", "https://applepay.cdn-apple.com"]);
  });

  it("allows Moyasar's API and nothing else from a third party, and keeps the form's AppSignal reporter out", () => {
    expect(policy["connect-src"]).toEqual(["'self'", MOYASAR_API]);
    const all = checkoutPolicy({ nonce: "abc" });
    expect(all).not.toContain("appsignal");
    expect([...all.matchAll(/https?:\/\/[^\s;]+/g)].map((match) => match[0])).toEqual(["https://applepay.cdn-apple.com", MOYASAR_API]);
  });

  it("forbids framing, plugins, other bases and a default that is not this origin", () => {
    expect(policy["default-src"]).toEqual(["'self'"]);
    expect(policy["frame-ancestors"]).toEqual(["'none'"]);
    expect(policy["frame-src"]).toEqual(["'none'"]);
    expect(policy["child-src"]).toBeUndefined();
    expect(policy["object-src"]).toEqual(["'none'"]);
    expect(policy["base-uri"]).toEqual(["'self'"]);
  });

  it("allows eval and web sockets only in development", () => {
    const dev = directives(checkoutPolicy({ nonce: "abc", dev: true }));
    expect(dev["script-src"]).toContain("'unsafe-eval'");
    expect(dev["connect-src"]).toContain("ws:");
    expect(policy["script-src"]).not.toContain("'unsafe-eval'");
    expect(policy["connect-src"]).not.toContain("ws:");
  });
});
