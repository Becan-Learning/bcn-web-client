import { describe, expect, it } from "vitest";
import { firstSentence } from "./first-sentence";

describe("firstSentence", () => {
  it("cuts an English answer after its first full stop", () => {
    expect(firstSentence("Revenue is recognised when control passes. Then we book it.")).toBe("Revenue is recognised when control passes.");
  });

  it("cuts after ! and ?", () => {
    expect(firstSentence("Good question! Here is why.")).toBe("Good question!");
    expect(firstSentence("Why does it matter? Because of timing.")).toBe("Why does it matter?");
  });

  it("cuts an Arabic answer at the full stop, the Arabic question mark and the Arabic semicolon", () => {
    expect(firstSentence("يُعترف بالإيراد عند التسليم. ثم نسجّله في الدفاتر.")).toBe("يُعترف بالإيراد عند التسليم.");
    expect(firstSentence("لماذا نؤجّل الاعتراف؟ لأن السيطرة لم تنتقل بعد.")).toBe("لماذا نؤجّل الاعتراف؟");
    expect(firstSentence("هذا هو الشرط؛ وذاك هو الاستثناء.")).toBe("هذا هو الشرط؛");
  });

  it("cuts at a newline even without a terminator", () => {
    expect(firstSentence("أول سطر بلا نقطة\nوالسطر الثاني.")).toBe("أول سطر بلا نقطة");
  });

  it("returns the whole text when there is no terminator", () => {
    expect(firstSentence("an answer with no terminator")).toBe("an answer with no terminator");
  });

  it("ignores leading whitespace and trims the result", () => {
    expect(firstSentence("  \n  Hello there.  Next.")).toBe("Hello there.");
    expect(firstSentence("   ")).toBe("");
  });

  it("does not cut inside a number or an abbreviation without a following space", () => {
    expect(firstSentence("The ratio is 3.5 to 1. Next.")).toBe("The ratio is 3.5 to 1.");
  });

  it("keeps a run of terminators together and the terminator at the very end", () => {
    expect(firstSentence("Really?! Yes.")).toBe("Really?!");
    expect(firstSentence("Done.")).toBe("Done.");
  });
});
