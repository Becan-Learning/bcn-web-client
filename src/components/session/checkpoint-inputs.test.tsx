// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { checkpointView } from "@/lib/session/snapshot.test-helper";
import { ChoiceButtons, NumberAnswer } from "./checkpoint-inputs";

afterEach(cleanup);

function providers(locale: "ar" | "en" = "en") {
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
  return Wrapper;
}

describe("ChoiceButtons", () => {
  it("labels the group by the question in the explanation language and answers through the core", async () => {
    const onChoose = vi.fn();
    render(<ChoiceButtons lang="ar" checkpoint={checkpointView({ disabled: ["a"] })!} onChoose={onChoose} />, { wrapper: providers("en") });
    const group = screen.getByRole("group", { name: "متى تعترف إيرباص بالإيراد؟" });
    expect(group.getAttribute("lang")).toBe("ar");
    expect(group.getAttribute("dir")).toBe("rtl");
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["عند توقيع العقد", "عند الدفع", "عند تسليم الطائرات"]);
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(buttons[1]!);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("b");
  });

  it("shows each choice's letter in a badge on the answer panel, hidden from a screen reader", () => {
    render(<ChoiceButtons lang="en" checkpoint={checkpointView()!} onChoose={() => {}} badges />, { wrapper: providers("en") });
    const first = screen.getAllByRole("button")[0]!;
    expect(first.querySelector("[aria-hidden='true']")?.textContent).toBe("A");
    expect(first.textContent).toContain("عند توقيع العقد");
  });
});

describe("NumberAnswer", () => {
  const mountField = (primary = true) => {
    const onAnswer = vi.fn();
    render(
      <NumberAnswer lang="ar" checkpoint={checkpointView({ type: "number", choices: [], field: { label: "الإيراد في 31 يوليو", unit: "دولار" } })!} onAnswer={onAnswer} primary={primary} />,
      { wrapper: providers("en") },
    );
    return onAnswer;
  };

  it("shows the field with its label and unit, and answers with Western or Arabic-Indic digits", async () => {
    const onAnswer = mountField();
    const field = screen.getByRole("textbox", { name: /الإيراد في 31 يوليو/ });
    expect(field.getAttribute("dir")).toBe("ltr");
    expect(screen.getByText("دولار")).toBeTruthy();
    await userEvent.type(field, "٨٠٠٠");
    await userEvent.click(screen.getByRole("button", { name: en.Session.answer }));
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(8000, "٨٠٠٠");
  });

  it("submits on Enter", async () => {
    const onAnswer = mountField();
    await userEvent.type(screen.getByRole("textbox"), "12.5{Enter}");
    expect(onAnswer).toHaveBeenCalledWith(12.5, "12.5");
  });

  it("does not answer with something that is not a number, says so, and clears the message when typing again", async () => {
    const onAnswer = mountField();
    await userEvent.type(screen.getByRole("textbox"), "abc");
    await userEvent.click(screen.getByRole("button", { name: en.Session.answer }));
    expect(onAnswer).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(en.Session.numberInvalid);
    expect(screen.getByRole("textbox").getAttribute("aria-invalid")).toBe("true");
    await userEvent.type(screen.getByRole("textbox"), "1");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is amber only when it is the main button", () => {
    mountField(true);
    expect(screen.getByRole("button", { name: en.Session.answer }).className).toContain("bg-pressable");
    cleanup();
    mountField(false);
    expect(screen.getByRole("button", { name: en.Session.answer }).className).not.toContain("bg-pressable");
  });
});
