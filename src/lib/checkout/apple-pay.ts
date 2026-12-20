/* Whether this browser has Apple Pay built in. Framework-free; read in the browser only (it looks at `window`).

   Why "built in" and not just "`ApplePaySession` exists": the Payment Form loads Apple's own script (`apple-pay-sdk.js`) whenever it is given `apple_pay` options. In a browser with no Apple Pay (Chrome, Edge or Firefox
   on a computer) that script defines its own `window.ApplePaySession`, whose `canMakePayments()` is true, and a payment then opens a window in an `iframe` from Apple (scan a code with an iPhone). The payment pages forbid
   frames (`frame-src 'none'`), so that flow would show a button that cannot work. Apple's script is a plain JS class, so the browser's own `ApplePaySession` is told apart by `[native code]`; the answer stays right
   even after the script has loaded. */

/** The Apple Pay JS API version asked for, and passed on to the form (`apple_pay.version`). */
export const APPLE_PAY_VERSION = 6;

type ApplePayGlobal = { canMakePayments: () => boolean; supportsVersion: (version: number) => boolean };

export function applePayOffered(): boolean {
  try {
    if (window.location.protocol !== "https:") return false;
    const session = (window as unknown as { ApplePaySession?: ApplePayGlobal }).ApplePaySession;
    if (!session) return false;
    if (!Function.prototype.toString.call(session).includes("[native code]")) return false;
    return session.canMakePayments() === true && session.supportsVersion(APPLE_PAY_VERSION) === true;
  } catch {
    return false;
  }
}
