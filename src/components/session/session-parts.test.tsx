// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { RotateNotice } from "./session-parts";
import { LANDSCAPE_PHONE_MQ, useLandscapePhone } from "./use-landscape-phone";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Probe() {
  return <p data-testid="probe">{String(useLandscapePhone())}</p>;
}

describe("the rotate notice", () => {
  it("applies to a phone held sideways (landscape, short, touch), not to an upright phone or a wide window", () => {
    /* الشرط نفسه في CSS (`landscape-phone` في globals.css) وفي الخطّاف: يتّفقان نصًّا */
    const css = readFileSync("src/styles/globals.css", "utf8");
    expect(css).toContain(`@custom-variant landscape-phone (@media ${LANDSCAPE_PHONE_MQ});`);
    expect(LANDSCAPE_PHONE_MQ).toBe("(orientation: landscape) and (max-height: 30rem) and (pointer: coarse)");
  });

  it("is on for a sideways phone", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === LANDSCAPE_PHONE_MQ, addEventListener: () => {}, removeEventListener: () => {} }));
    render(<Probe />);
    expect(screen.getByTestId("probe").textContent).toBe("true");
  });

  it("is off for an upright phone", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query !== LANDSCAPE_PHONE_MQ, addEventListener: () => {}, removeEventListener: () => {} }));
    render(<Probe />);
    expect(screen.getByTestId("probe").textContent).toBe("false");
  });

  it.each([["ar", ar], ["en", en]] as const)("asks for upright in %s and shows only under the landscape-phone variant", async (locale, messages) => {
    const dismiss = vi.fn();
    render(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <RotateNotice open onDismiss={dismiss} />
      </NextIntlClientProvider>,
    );
    const dialog = screen.getByRole("dialog", { name: messages.Session.rotate });
    expect(messages.Session.rotate).toBe(locale === "ar" ? "اقلب الجوال رأسيًا" : "Turn your phone upright");
    const root = dialog.parentElement!;
    expect(root.className).toContain("hidden");
    expect(root.className).toContain("landscape-phone:flex");
    expect(root.className).not.toContain("portrait");
    await userEvent.click(screen.getByRole("button", { name: messages.Session.okay }));
    expect(dismiss).toHaveBeenCalledOnce();
  });
});
