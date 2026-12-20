import { describe, expect, it } from "vitest";
import { whatsappHref } from "./support";

describe("whatsappHref", () => {
  it("encodes the message, newlines included", () => {
    expect(whatsappHref("a b\nc")).toBe("https://wa.me/966501473370?text=a%20b%0Ac");
  });
});
