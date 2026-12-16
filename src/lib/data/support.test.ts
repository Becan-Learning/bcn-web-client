import { describe, expect, it } from "vitest";
import { BANK_DETAILS, groupIban, whatsappHref } from "./support";

describe("bank details", () => {
  it("keeps the IBAN ungrouped as SA plus 22 digits and the account number as digits", () => {
    expect(BANK_DETAILS.iban).toMatch(/^SA\d{22}$/);
    expect(BANK_DETAILS.accountNumber).toMatch(/^\d{6,20}$/);
  });

  it("has a name for the bank and the holder in both languages", () => {
    for (const name of [BANK_DETAILS.bankName, BANK_DETAILS.accountHolder]) {
      expect(name.ar.trim()).not.toBe("");
      expect(name.en.trim()).not.toBe("");
    }
  });

  it("has a valid IBAN that holds the account number", () => {
    const { iban, accountNumber } = BANK_DETAILS;
    /* ISO 13616: the country and check digits move to the end, letters become numbers (S 28, A 10), and the remainder by 97 is 1 */
    expect(BigInt(`${iban.slice(4)}2810${iban.slice(2, 4)}`) % BigInt(97)).toBe(BigInt(1));
    expect(iban.endsWith(accountNumber)).toBe(true);
  });
});

describe("groupIban", () => {
  it("groups in fours and drops spaces it was given", () => {
    expect(groupIban("SA0380000000608010167519")).toBe("SA03 8000 0000 6080 1016 7519");
    expect(groupIban("SA03 8000 0000 6080 1016 7519")).toBe("SA03 8000 0000 6080 1016 7519");
    expect(groupIban("SA03")).toBe("SA03");
  });
});

describe("whatsappHref", () => {
  it("encodes the message, newlines included", () => {
    expect(whatsappHref("a b\nc")).toBe("https://wa.me/966501473370?text=a%20b%0Ac");
  });
});
