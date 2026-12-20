// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import { COUPON_REASONS } from "@/lib/checkout/coupon";
import { CouponPanel, type CouponPanelProps } from "./coupon-panel";

const replace = vi.fn();
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ replace }), Link: () => null }));

const none = { priceHalalas: 7900, discountHalalas: 0, totalHalalas: 7900, coupon: null };
const applied = (auto: boolean) => ({ priceHalalas: 7900, discountHalalas: 800, totalHalalas: 7100, coupon: { code: "sara10", percentOff: 10, amountOffHalalas: null, auto } });
const setup = (props: Partial<CouponPanelProps> = {}, locale: "ar" | "en" = "en") =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <CouponPanel planId="lite" courseId="cs101" quote={none} typed="" reason={null} {...props} />
    </NextIntlClientProvider>,
  );
afterEach(() => { cleanup(); replace.mockReset(); });

describe("the code field", () => {
  it("lowercases what is typed and keeps only English letters and digits", async () => {
    const user = userEvent.setup();
    setup();
    const field = screen.getByRole("textbox", { name: new RegExp(en.Checkout.coupon.label) }) as HTMLInputElement;
    await user.type(field, "SARA-10 ص!");
    expect(field.value).toBe("sara10");
  });

  it("keeps the Apply button off until the code could be one (3 characters)", async () => {
    const user = userEvent.setup();
    setup();
    const apply = screen.getByRole("button", { name: en.Checkout.coupon.apply }) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    await user.type(screen.getByRole("textbox"), "sa");
    expect(apply.disabled).toBe(true);
    await user.type(screen.getByRole("textbox"), "r");
    expect(apply.disabled).toBe(false);
  });

  it("moves to the same Plan and Course with the code, so the quote is read with it", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(screen.getByRole("textbox"), "Sara10{Enter}");
    expect(replace).toHaveBeenCalledWith("/checkout?plan=lite&course=cs101&code=sara10", { scroll: false });
  });

  it("sends nothing for a code that is too short", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(screen.getByRole("textbox"), "ab{Enter}");
    expect(replace).not.toHaveBeenCalled();
  });

  it("starts with the code the page was opened with", () => {
    setup({ typed: "sara10" });
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("sara10");
  });
});

describe("a refused code", () => {
  it.each(["ar", "en"] as const)("says why in %s, with the code left to edit, and shows no discount", (locale) => {
    setup({ typed: "sara10", reason: "ended" }, locale);
    const messages = (locale === "ar" ? ar : en).Checkout.coupon;
    expect(screen.getByRole("alert").textContent).toBe(messages.reasons.ended);
    expect(screen.getByRole("textbox").getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByTestId("coupon-applied")).toBeNull();
  });

  it("stops saying it once the student edits the code", async () => {
    const user = userEvent.setup();
    setup({ typed: "sara10", reason: "ended" });
    await user.type(screen.getByRole("textbox"), "1");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("has words in both languages for every reason, none of which says whose code it is", () => {
    for (const reason of COUPON_REASONS) {
      expect(ar.Checkout.coupon.reasons[reason], reason).toBeTruthy();
      expect(en.Checkout.coupon.reasons[reason], reason).toBeTruthy();
    }
    expect(ar.Checkout.coupon.reasons.notForAccount).toBe("كود الخصم هذا مو لحسابك. تقدر تدفع بدونه أو تجرّب كود ثاني.");
    expect(en.Checkout.coupon.reasons.notForAccount).not.toMatch(/email|someone|belongs/i);
  });

  it("is said beside an applied Coupon too (a bad link code while the Account's own Coupon applies)", () => {
    setup({ quote: applied(true), typed: "bad", reason: "notFound" });
    expect(screen.getByRole("alert").textContent).toBe(en.Checkout.coupon.reasons.notFound);
    expect(screen.getByTestId("coupon-applied")).toBeTruthy();
  });
});

describe("an applied Coupon", () => {
  it.each(["ar", "en"] as const)("shows the price, the discount and the total of the quote in %s", (locale) => {
    setup({ quote: applied(false), typed: "sara10" }, locale);
    const text = screen.getByTestId("coupon-applied").textContent!;
    const m = (locale === "ar" ? ar : en).Checkout.coupon;
    const money = (n: string) => (locale === "ar" ? `${n} ريال` : `SAR ${n}`);
    expect(text).toContain(m.applied.replace("{code}", "sara10"));
    expect(text).toContain(`${m.price}${money("79")}`);
    expect(text).toContain(`${m.discountPercent.replace("{percent}", "10")}${money("8")}`);
    expect(text).toContain(`${m.total}${money("71")}`);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("calls a fixed-amount Coupon just the discount", () => {
    setup({ quote: { ...applied(false), coupon: { code: "ten", percentOff: null, amountOffHalalas: 800, auto: false } } });
    expect(screen.getByTestId("coupon-applied").textContent).toContain(`${en.Checkout.coupon.discount}SAR 8`);
  });

  it("says a Coupon the backend applied by itself was applied for the student", () => {
    setup({ quote: applied(true) });
    expect(screen.getByTestId("coupon-applied").textContent).toContain(en.Checkout.coupon.appliedAuto.replace("{code}", "sara10"));
  });

  it("removes it by asking for no Coupon at all, so the Account's own does not come back", async () => {
    const user = userEvent.setup();
    setup({ quote: applied(true) });
    await user.click(screen.getByRole("button", { name: en.Checkout.coupon.removeLabel.replace("{code}", "sara10") }));
    expect(replace).toHaveBeenCalledWith("/checkout?plan=lite&course=cs101&withoutCoupon=true", { scroll: false });
  });
});
