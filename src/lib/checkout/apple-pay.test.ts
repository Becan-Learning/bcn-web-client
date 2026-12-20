// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { APPLE_PAY_VERSION, applePayOffered } from "./apple-pay";

type Stub = { canMakePayments: () => boolean; supportsVersion: (version: number) => boolean };

/** What the browser's own `ApplePaySession` looks like to `Function.prototype.toString`: a bound function prints as "function () { [native code] }", as a built-in does. */
function native(over: Partial<Stub> = {}) {
  const session = (function ApplePaySession() {}).bind(null) as unknown as Stub;
  session.canMakePayments = over.canMakePayments ?? (() => true);
  session.supportsVersion = over.supportsVersion ?? (() => true);
  return session;
}
const install = (session: unknown) => vi.stubGlobal("ApplePaySession", session);
const protocol = (value: string) => vi.spyOn(window, "location", "get").mockReturnValue({ protocol: value } as Location);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("applePayOffered", () => {
  it("is 6, the version the form is given", () => expect(APPLE_PAY_VERSION).toBe(6));

  it("is false with no ApplePaySession", () => {
    protocol("https:");
    expect(applePayOffered()).toBe(false);
  });

  it("is false for a plain JS class: Apple's own script, loaded in a browser with no Apple Pay", () => {
    protocol("https:");
    class ApplePaySession {
      static canMakePayments = () => true;
      static supportsVersion = () => true;
    }
    install(ApplePaySession);
    expect(applePayOffered()).toBe(false);
  });

  it("is true for the browser's own session that can pay and supports version 6", () => {
    protocol("https:");
    const supportsVersion = vi.fn(() => true);
    install(native({ supportsVersion }));
    expect(applePayOffered()).toBe(true);
    expect(supportsVersion).toHaveBeenCalledWith(6);
  });

  it("is false over http", () => {
    protocol("http:");
    install(native());
    expect(applePayOffered()).toBe(false);
  });

  it("is false when the browser cannot make payments", () => {
    protocol("https:");
    install(native({ canMakePayments: () => false }));
    expect(applePayOffered()).toBe(false);
  });

  it("is false when version 6 is not supported", () => {
    protocol("https:");
    install(native({ supportsVersion: () => false }));
    expect(applePayOffered()).toBe(false);
  });

  it("is false when the browser throws", () => {
    protocol("https:");
    install(native({ canMakePayments: () => { throw new Error("InvalidAccessError"); } }));
    expect(applePayOffered()).toBe(false);
  });
});
